-- 站內聊天：只有對話雙方看得到（只新增，不移除任何既有規則或資料）
create table public.chats (
  id bigint generated always as identity primary key,
  a uuid not null references auth.users on delete cascade,
  b uuid not null references auth.users on delete cascade,
  a_name text not null check (char_length(a_name) between 1 and 100),
  b_name text not null,
  subject text not null,
  created_at timestamptz not null default now(),
  check (a <> b)
);
create unique index chats_pair on public.chats (least(a, b), greatest(a, b));
create table public.messages (
  id bigint generated always as identity primary key,
  chat_id bigint not null references public.chats on delete cascade,
  sender uuid not null default auth.uid() references auth.users on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index messages_chat on public.messages (chat_id, id);
alter table public.chats enable row level security;
alter table public.messages enable row level security;
grant select on public.chats to authenticated;
grant select on public.messages to authenticated;
grant insert (chat_id, body) on public.messages to authenticated;
create policy chats_read on public.chats for select to authenticated using (auth.uid() in (a, b));
create policy messages_read on public.messages for select to authenticated using (
  exists (select 1 from public.chats c where c.id = chat_id and auth.uid() in (c.a, c.b)));
create policy messages_add on public.messages for insert to authenticated with check (
  sender = auth.uid() and exists (select 1 from public.chats c where c.id = chat_id and auth.uid() in (c.a, c.b)));

-- 防洗版：每人每分鐘最多 20 則
create function public.limit_messages() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.messages where sender = new.sender and created_at > now() - interval '1 minute') >= 20 then
    raise exception '傳送太快，請稍後再試';
  end if;
  return new;
end $$;
create trigger messages_limit before insert on public.messages for each row execute function public.limit_messages();

-- 只能從刊登內容、報價或洽詢開啟對話；對象由資料庫決定，每人每天最多開 20 個新對話
create function public.start_chat(p_kind text, p_id bigint, p_name text) returns bigint
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); other uuid; label text; topic text; found_id bigint;
begin
  if me is null then raise exception '請先登入'; end if;
  if p_kind = 'demand' then select d.owner, '買家', d.title into other, label, topic from public.demands d where d.id = p_id;
  elsif p_kind = 'factory' then select f.owner, f.title, f.title into other, label, topic from public.factories f where f.id = p_id;
  elsif p_kind = 'capacity' then select c.owner, '產能提供者', c.title into other, label, topic from public.capacities c where c.id = p_id;
  elsif p_kind = 'bid' then select q.owner, q.name, d.title into other, label, topic
    from public.bids q join public.demands d on d.id = q.demand_id where q.id = p_id and d.owner = me;
  elsif p_kind = 'inquiry' then select i.owner, i.name, c.title into other, label, topic
    from public.inquiries i join public.capacities c on c.id = i.capacity_id where i.id = p_id and c.owner = me;
  end if;
  if other is null or other = me then raise exception '無法開啟這個對話'; end if;
  select id into found_id from public.chats where least(a, b) = least(me, other) and greatest(a, b) = greatest(me, other);
  if found_id is not null then return found_id; end if;
  if (select count(*) from public.chats where a = me and created_at > now() - interval '1 day') >= 20 then
    raise exception '今天開啟的新對話已達上限';
  end if;
  insert into public.chats (a, b, a_name, b_name, subject) values (me, other, btrim(p_name), label, topic) returning id into found_id;
  return found_id;
end $$;
revoke execute on function public.start_chat(text, bigint, text) from public, anon;
grant execute on function public.start_chat(text, bigint, text) to authenticated;
