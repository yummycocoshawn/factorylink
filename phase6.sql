-- 資料庫端搜尋與分頁（只新增函式）。以呼叫者身分執行，原有存取規則照樣生效
create function public.search_ids(
  p_kind text, p_today date, p_q text default '', p_region text default '',
  p_proc text default '', p_mat text default '', p_date date default null,
  p_ids bigint[] default null, p_mine boolean default false, p_mine_ids bigint[] default '{}',
  p_sort text default '', p_offset int default 0
) returns table (id bigint, total bigint)
language sql stable set search_path = '' as $$
  with base as (
    select d.id, d.owner, d.place, d.created_at, d.deadline as due,
      concat(d.title, d.place, d.detail) as body, concat_ws(' ', d.title, d.detail, d.process, d.material) as tags
    from public.demands d where p_kind = 'demand'
    union all
    select f.id, f.owner, f.place, f.created_at, null::date,
      concat(f.title, f.place, f.detail), concat_ws(' ', f.title, f.detail, f.equipment)
    from public.factories f where p_kind = 'factory'
    union all
    select c.id, c.owner, c.place, c.created_at, c.start_date,
      concat(c.title, c.place, c.detail), concat_ws(' ', c.title, c.detail)
    from public.capacities c where p_kind = 'capacity'
      and (c.end_date >= p_today or c.owner = auth.uid())
      and (p_date is null or p_date between c.start_date and c.end_date)
  )
  select b.id, count(*) over ()
  from base b left join public.bid_counts() n on p_kind = 'demand' and n.demand_id = b.id
  where (p_q = '' or strpos(lower(b.body), lower(p_q)) > 0)
    and (p_region = '' or btrim(b.place) = p_region)
    and (p_proc = '' or b.tags ~* p_proc)
    and (p_mat = '' or b.tags ~* p_mat)
    and (p_ids is null or b.id = any(p_ids))
    and (not p_mine or b.owner = auth.uid() or b.id = any(p_mine_ids))
  order by
    case when p_sort = 'old' then b.created_at end,
    case when p_sort = 'soon' then coalesce(b.due, date '9999-12-31') end,
    case when p_sort = 'few' then coalesce(n.factories, 0) end,
    b.created_at desc, b.id desc
  limit 12 offset greatest(p_offset, 0)
$$;
grant execute on function public.search_ids to anon, authenticated;

create function public.places(p_kind text) returns table (place text)
language sql stable set search_path = '' as $$
  select btrim(d.place) from public.demands d where p_kind = 'demand'
  union select btrim(f.place) from public.factories f where p_kind = 'factory'
  union select btrim(c.place) from public.capacities c where p_kind = 'capacity'
  order by 1
$$;
grant execute on function public.places to anon, authenticated;
