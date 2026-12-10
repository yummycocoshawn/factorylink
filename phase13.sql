-- 訂單進度、檢舉與停權、工程圖格式、備份、Email 通知
-- （新增資料表與函式；只調整 can_trade 與圖面儲存區的格式限制，不刪除任何資料）

-- ===== 1. 停權 =====
create table public.banned (
  user_id uuid primary key references auth.users on delete cascade,
  reason text not null default '' check (char_length(reason) <= 200),
  created_at timestamptz not null default now()
);
alter table public.banned enable row level security;

-- 停權的帳號視同未認證，所有互動功能都關閉
create or replace function public.can_trade() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or (
    exists (select 1 from public.buyer_verifications b where b.owner = auth.uid() and b.status = 'approved')
    and not exists (select 1 from public.banned x where x.user_id = auth.uid()))
$$;

create function public.am_banned() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.banned x where x.user_id = auth.uid())
$$;
revoke execute on function public.am_banned() from public, anon;
grant execute on function public.am_banned() to authenticated;

-- ===== 2. 檢舉 =====
create table public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('demand', 'factory', 'capacity', 'chat')),
  item_id bigint not null,
  reason text not null check (char_length(btrim(reason)) between 1 and 500),
  closed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (reporter, kind, item_id)
);
alter table public.reports enable row level security;
grant insert (kind, item_id, reason) on public.reports to authenticated;
create policy reports_add on public.reports for insert to authenticated with check (
  reporter = auth.uid()
  and (kind <> 'chat' or exists (select 1 from public.chats c where c.id = item_id and auth.uid() in (c.a, c.b))));

create function public.admin_reports()
returns table (id bigint, kind text, item_id bigint, title text, reason text, reporter text,
  target uuid, target_email text, target_banned boolean, detail text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  return query
    with t as (
      select r.*, case r.kind
          when 'demand' then (select d.owner from public.demands d where d.id = r.item_id)
          when 'factory' then (select f.owner from public.factories f where f.id = r.item_id)
          when 'capacity' then (select c.owner from public.capacities c where c.id = r.item_id)
          else (select case when c.a = r.reporter then c.b else c.a end from public.chats c where c.id = r.item_id)
        end as who
      from public.reports r where not r.closed)
    select t.id, t.kind, t.item_id,
      coalesce(case t.kind
        when 'demand' then (select d.title from public.demands d where d.id = t.item_id)
        when 'factory' then (select f.title from public.factories f where f.id = t.item_id)
        when 'capacity' then (select c.title from public.capacities c where c.id = t.item_id)
        else (select c.subject from public.chats c where c.id = t.item_id)
      end, '（內容已刪除）'),
      t.reason, (select u.email::text from auth.users u where u.id = t.reporter),
      t.who, (select u.email::text from auth.users u where u.id = t.who),
      exists (select 1 from public.banned x where x.user_id = t.who),
      -- 被檢舉的對話只給管理者看對方最近 10 則
      case when t.kind = 'chat' then (select string_agg(m.body, E'\n' order by m.id) from (
        select g.id, g.body from public.messages g where g.chat_id = t.item_id and g.sender = t.who order by g.id desc limit 10) m) end,
      t.created_at
    from t order by t.created_at;
end $$;

create function public.admin_report_action(p_id bigint, p_action text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.reports;
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  select * into r from public.reports where id = p_id;
  if r.id is null then raise exception '找不到這筆檢舉'; end if;
  if p_action = 'remove' then
    if r.kind = 'demand' then delete from public.demands where id = r.item_id;
    elsif r.kind = 'factory' then delete from public.factories where id = r.item_id;
    elsif r.kind = 'capacity' then delete from public.capacities where id = r.item_id;
    else raise exception '對話不能下架，請改用停權';
    end if;
    update public.reports set closed = true where kind = r.kind and item_id = r.item_id;
  elsif p_action = 'dismiss' then
    update public.reports set closed = true where id = p_id;
  else
    raise exception '動作不正確';
  end if;
end $$;

create function public.admin_ban(p_user uuid, p_ban boolean, p_reason text default '') returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  if exists (select 1 from public.admins a where a.user_id = p_user) then raise exception '不能停權管理者'; end if;
  if p_ban then
    insert into public.banned (user_id, reason) values (p_user, left(coalesce(p_reason, ''), 200)) on conflict (user_id) do nothing;
  else
    delete from public.banned where user_id = p_user;
  end if;
end $$;

create function public.admin_banned() returns table (user_id uuid, email text, reason text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  return query select x.user_id, u.email::text, x.reason from public.banned x join auth.users u on u.id = x.user_id;
end $$;

-- 下架時管理者要能清掉照片與圖面檔
create policy admin_files_del on storage.objects for delete to authenticated using (
  bucket_id in ('factory-photos', 'drawings') and public.is_admin());

-- ===== 3. 訂單進度 =====
create table public.orders (
  id bigint generated always as identity primary key,
  demand_id bigint not null references public.demands on delete cascade,
  bid_id bigint references public.bids on delete set null,
  buyer uuid not null references auth.users on delete cascade,
  supplier uuid not null references auth.users on delete cascade,
  supplier_name text not null,
  price bigint not null,
  days int not null,
  stage text not null default 'pending'
    check (stage in ('pending', 'confirmed', 'sample', 'production', 'shipped', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index orders_one_active on public.orders (demand_id) where stage <> 'cancelled';
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id bigint not null references public.orders on delete cascade,
  stage text not null,
  note text not null default '' check (char_length(note) <= 300),
  actor uuid not null references auth.users on delete cascade,
  created_at timestamptz not null default now()
);
-- 不開放直接讀寫，一律透過下面的函式
alter table public.orders enable row level security;
alter table public.order_events enable row level security;

create function public.create_order(p_bid bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare q public.bids; d public.demands; new_id bigint;
begin
  if not public.can_trade() then raise exception '完成公司認證後才能使用'; end if;
  select * into q from public.bids where id = p_bid;
  select * into d from public.demands where id = q.demand_id for update;
  if d.id is null or d.owner <> auth.uid() then raise exception '只能選擇自己需求收到的報價'; end if;
  if d.status not in ('open', 'talking') then raise exception '這則需求目前不能成立訂單'; end if;
  insert into public.orders (demand_id, bid_id, buyer, supplier, supplier_name, price, days)
    values (d.id, q.id, d.owner, q.owner, q.name, q.price, q.days) returning id into new_id;
  insert into public.order_events (order_id, stage, actor) values (new_id, 'pending', auth.uid());
  update public.demands set status = 'matched' where id = d.id;
  return new_id;
end $$;

create function public.update_order(p_id bigint, p_stage text, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; me uuid := auth.uid(); ok boolean;
begin
  if not public.can_trade() then raise exception '完成公司認證後才能使用'; end if;
  select * into o from public.orders where id = p_id for update;
  if o.id is null or me not in (o.buyer, o.supplier) then raise exception '找不到這筆訂單'; end if;
  ok := case p_stage
    when 'confirmed' then me = o.supplier and o.stage = 'pending'
    when 'sample' then me = o.supplier and o.stage = 'confirmed'
    when 'production' then me = o.supplier and o.stage in ('confirmed', 'sample')
    when 'shipped' then me = o.supplier and o.stage = 'production'
    when 'completed' then me = o.buyer and o.stage = 'shipped'
    when 'cancelled' then o.stage in ('pending', 'confirmed', 'sample', 'production')
    else false end;
  if not coalesce(ok, false) then raise exception '目前的進度不能這樣更新'; end if;
  update public.orders set stage = p_stage, updated_at = now() where id = p_id;
  insert into public.order_events (order_id, stage, note, actor) values (p_id, p_stage, left(coalesce(p_note, ''), 300), me);
  if p_stage = 'completed' then update public.demands set status = 'done' where id = o.demand_id;
  elsif p_stage = 'cancelled' then update public.demands set status = 'open' where id = o.demand_id;
  end if;
end $$;

create function public.my_orders()
returns table (id bigint, title text, supplier_name text, price bigint, days int, stage text,
  i_am_buyer boolean, updated_at timestamptz, events jsonb)
language sql stable security definer set search_path = '' as $$
  select o.id, d.title, o.supplier_name, o.price, o.days, o.stage, o.buyer = auth.uid(), o.updated_at,
    (select jsonb_agg(jsonb_build_object('stage', e.stage, 'note', e.note, 'at', e.created_at, 'mine', e.actor = auth.uid()) order by e.id)
     from public.order_events e where e.order_id = o.id)
  from public.orders o join public.demands d on d.id = o.demand_id
  where auth.uid() in (o.buyer, o.supplier) and public.can_trade()
  order by o.updated_at desc
$$;

-- ===== 4. 工程圖格式 =====
update storage.buckets set file_size_limit = 10485760,
  allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'application/octet-stream']
  where id = 'drawings';
create policy drawings_types on storage.objects as restrictive for insert to authenticated with check (
  bucket_id <> 'drawings' or lower(name) ~ '\.(pdf|jpg|png|step|stp|igs|iges|dwg|dxf)$');

-- ===== 5. 管理者備份 =====
create function public.admin_export() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  return jsonb_build_object(
    'exported_at', now(),
    'users', (select jsonb_agg(jsonb_build_object('id', id, 'email', email, 'created_at', created_at)) from auth.users),
    'demands', (select jsonb_agg(t) from public.demands t),
    'factories', (select jsonb_agg(t) from public.factories t),
    'capacities', (select jsonb_agg(t) from public.capacities t),
    'bids', (select jsonb_agg(t) from public.bids t),
    'inquiries', (select jsonb_agg(t) from public.inquiries t),
    'chats', (select jsonb_agg(t) from public.chats t),
    'messages', (select jsonb_agg(t) from public.messages t),
    'reviews', (select jsonb_agg(t) from public.reviews t),
    'buyer_verifications', (select jsonb_agg(t) from public.buyer_verifications t),
    'factory_verifications', (select jsonb_agg(t) from public.factory_verifications t),
    'orders', (select jsonb_agg(t) from public.orders t),
    'order_events', (select jsonb_agg(t) from public.order_events t),
    'reports', (select jsonb_agg(t) from public.reports t),
    'banned', (select jsonb_agg(t) from public.banned t));
end $$;

-- ===== 6. Email 通知佇列 =====
create table public.mail_outbox (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  subject text not null,
  body text not null,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create table public.mail_key (hash text primary key);
alter table public.mail_outbox enable row level security;
alter table public.mail_key enable row level security;

-- 同一人、同一主旨一小時內只排一封，避免洗信箱
create function public.queue_mail(p_user uuid, p_subject text, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into public.mail_outbox (user_id, subject, body)
  select p_user, p_subject, p_body where not exists (
    select 1 from public.mail_outbox m
    where m.user_id = p_user and m.subject = p_subject and m.created_at > now() - interval '1 hour')
$$;
revoke execute on function public.queue_mail(uuid, text, text) from public, anon, authenticated;

create function public.mail_events() returns trigger
language plpgsql security definer set search_path = '' as $$
declare who uuid; t text;
begin
  if tg_table_name = 'bids' then
    select d.owner, d.title into who, t from public.demands d where d.id = new.demand_id;
    perform public.queue_mail(who, '你收到一筆新報價：' || t, '有工廠對「' || t || '」報價了。');
  elsif tg_table_name = 'inquiries' then
    select c.owner, c.title into who, t from public.capacities c where c.id = new.capacity_id;
    perform public.queue_mail(who, '你收到一筆新洽詢：' || t, '有人對「' || t || '」提出洽詢。');
  elsif tg_table_name = 'messages' then
    select case when c.a = new.sender then c.b else c.a end into who from public.chats c where c.id = new.chat_id;
    perform public.queue_mail(who, '你有新訊息', '有人在 FactoryLink 傳訊息給你。');
  elsif tg_table_name = 'buyer_verifications' then
    if new.status is distinct from old.status and new.status <> 'pending' then
      perform public.queue_mail(new.owner,
        case new.status when 'approved' then '公司認證已通過' else '公司認證未通過' end,
        case new.status when 'approved' then '你現在可以使用所有功能了。'
          else '請登入查看原因後重新送件。' end);
    end if;
  elsif tg_table_name = 'order_events' then
    select case when o.buyer = new.actor then o.supplier else o.buyer end, d.title into who, t
      from public.orders o join public.demands d on d.id = o.demand_id where o.id = new.order_id;
    perform public.queue_mail(who, '訂單進度更新：' || t || '（' || case new.stage
      when 'pending' then '買家已選定你' when 'confirmed' then '工廠已確認' when 'sample' then '打樣中'
      when 'production' then '生產中' when 'shipped' then '已出貨' when 'completed' then '已完成' else '已取消' end || '）',
      '「' || t || '」的訂單有新進度。');
  end if;
  return new;
end $$;
revoke execute on function public.mail_events() from public, anon, authenticated;
create trigger mail_bid after insert on public.bids for each row execute function public.mail_events();
create trigger mail_inquiry after insert on public.inquiries for each row execute function public.mail_events();
create trigger mail_message after insert on public.messages for each row execute function public.mail_events();
create trigger mail_verify after update on public.buyer_verifications for each row execute function public.mail_events();
create trigger mail_order after insert on public.order_events for each row execute function public.mail_events();

-- 寄信程式憑金鑰領取待寄清單；資料庫只存金鑰的雜湊值
create function public.mail_take(p_key text) returns table (email text, subject text, body text)
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.mail_key k
      where k.hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex')) then
    raise exception '金鑰不正確';
  end if;
  return query
    with due as (
      select m.id from public.mail_outbox m join auth.users u on u.id = m.user_id
      where m.sent_at is null and m.created_at > now() - interval '2 days'
        and u.email_confirmed_at is not null and u.email not like '%.example'
      order by m.id limit 20 for update of m skip locked),
    done as (
      update public.mail_outbox m set sent_at = now() from due where m.id = due.id
      returning m.user_id, m.subject, m.body)
    select u.email::text, done.subject, done.body from done join auth.users u on u.id = done.user_id;
end $$;

-- ===== 權限 =====
revoke execute on function public.admin_reports(), public.admin_report_action(bigint, text),
  public.admin_ban(uuid, boolean, text), public.admin_banned(), public.admin_export(),
  public.create_order(bigint), public.update_order(bigint, text, text), public.my_orders() from public, anon;
grant execute on function public.admin_reports(), public.admin_report_action(bigint, text),
  public.admin_ban(uuid, boolean, text), public.admin_banned(), public.admin_export(),
  public.create_order(bigint), public.update_order(bigint, text, text), public.my_orders() to authenticated;
revoke execute on function public.mail_take(text) from public;
grant execute on function public.mail_take(text) to anon;
