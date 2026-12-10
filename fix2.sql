-- 修正 admin_reports 欄位名稱衝突
create or replace function public.admin_reports()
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

