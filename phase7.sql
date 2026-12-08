-- 工廠詳細欄位與合作評價（只新增，不移除任何既有規則或資料）

-- 1. 工廠詳細欄位（工廠自填）
alter table public.factories
  add column founded int check (founded between 1900 and 2100),
  add column staff int check (staff between 1 and 1000000),
  add column moq int check (moq between 1 and 100000000),
  add column lead_days int check (lead_days between 1 and 3650);
grant select (founded, staff, moq, lead_days) on public.factories to anon;
grant update (founded, staff, moq, lead_days) on public.factories to authenticated;

-- 2. 合作評價：每人對每間工廠一則；不公開評價者是誰
create table public.reviews (
  id bigint generated always as identity primary key,
  factory_id bigint not null references public.factories on delete cascade,
  reviewer uuid not null default auth.uid() references auth.users on delete cascade,
  rating int not null check (rating between 1 and 5),
  comment text not null check (char_length(btrim(comment)) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (factory_id, reviewer)
);

-- 只有「自己的需求收過這家工廠帳號的報價，且已標為已媒合或已完成」才能評價
create function public.can_review(p_factory bigint) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.factories f
    join public.bids b on b.owner = f.owner
    join public.demands d on d.id = b.demand_id
    where f.id = p_factory and f.owner <> auth.uid()
      and d.owner = auth.uid() and d.status in ('matched', 'done')
  )
$$;
create function public.my_review(p_factory bigint) returns bigint
language sql stable security definer set search_path = '' as $$
  select r.id from public.reviews r where r.factory_id = p_factory and r.reviewer = auth.uid()
$$;
revoke execute on function public.can_review(bigint), public.my_review(bigint) from public, anon;
grant execute on function public.can_review(bigint), public.my_review(bigint) to authenticated;

alter table public.reviews enable row level security;
grant select (id, factory_id, rating, comment, created_at) on public.reviews to anon, authenticated;
grant insert (factory_id, rating, comment) on public.reviews to authenticated;
grant delete on public.reviews to authenticated;
create policy reviews_read on public.reviews for select using (true);
create policy reviews_add on public.reviews for insert to authenticated
  with check (reviewer = auth.uid() and public.can_review(factory_id));
create policy reviews_del on public.reviews for delete to authenticated using (reviewer = auth.uid());

create function public.factory_ratings() returns table (factory_id bigint, average numeric, reviews bigint)
language sql stable set search_path = '' as $$
  select r.factory_id, round(avg(r.rating), 1), count(r.id) from public.reviews r group by r.factory_id
$$;
grant execute on function public.factory_ratings() to anon, authenticated;
