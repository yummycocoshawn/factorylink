-- 第二批功能：截止日期、報價家數、收藏、工廠介紹頁
alter table public.demands add column deadline date;
grant update (deadline) on public.demands to authenticated;
drop trigger demands_touch on public.demands;
create trigger demands_touch before update on public.demands
  for each row when (old.title is distinct from new.title or old.place is distinct from new.place
    or old.detail is distinct from new.detail or old.deadline is distinct from new.deadline)
  execute function public.touch_updated_at();

-- 截止後不能再報價（以台灣日期計算）
drop policy bids_add on public.bids;
create policy bids_add on public.bids for insert to authenticated with check (
  owner = auth.uid()
  and exists (select 1 from public.demands d where d.id = demand_id and d.owner <> auth.uid()
    and (d.deadline is null or d.deadline >= (now() at time zone 'Asia/Taipei')::date))
);

-- 只公開每則需求的報價家數，不公開任何報價內容
create function public.bid_counts() returns table (demand_id bigint, factories bigint)
  language sql stable security definer set search_path = '' as
  $$ select b.demand_id, count(distinct b.owner) from public.bids b group by b.demand_id $$;
revoke execute on function public.bid_counts() from public;
grant execute on function public.bid_counts() to anon, authenticated;

-- 收藏：只有本人看得到
create table public.favorites (
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('demand','factory','capacity')),
  item_id bigint not null,
  primary key (owner, kind, item_id)
);
alter table public.favorites enable row level security;
grant select, insert, delete on public.favorites to authenticated;
create policy favorites_own on public.favorites for all to authenticated using (owner = auth.uid()) with check (owner = auth.uid());

-- 工廠介紹頁欄位
alter table public.factories
  add column equipment text not null default '' check (char_length(equipment) <= 1000),
  add column certs text not null default '' check (char_length(certs) <= 500);
grant update (equipment, certs) on public.factories to authenticated;
