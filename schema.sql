-- 在 Supabase 的 SQL Editor 貼上整份並按 Run（只需執行一次）
create table public.demands (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  place text not null check (char_length(place) between 1 and 50),
  detail text not null check (char_length(detail) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table public.factories (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  place text not null check (char_length(place) between 1 and 50),
  detail text not null check (char_length(detail) between 1 and 2000),
  contact text not null check (char_length(contact) between 1 and 200),
  created_at timestamptz not null default now()
);

create table public.bids (
  id bigint generated always as identity primary key,
  demand_id bigint not null references public.demands on delete cascade,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  price bigint not null check (price > 0),
  days int not null check (days > 0),
  contact text not null check (char_length(contact) between 1 and 200),
  created_at timestamptz not null default now()
);

alter table public.demands enable row level security;
alter table public.factories enable row level security;
alter table public.bids enable row level security;

grant select on public.demands to anon;
grant select, insert, delete on public.demands, public.factories, public.bids to authenticated;

-- 需求：任何人可看；只能新增、刪除自己的
create policy demands_read on public.demands for select using (true);
create policy demands_add on public.demands for insert to authenticated with check (owner = auth.uid());
create policy demands_del on public.demands for delete to authenticated using (owner = auth.uid());

-- 工廠（含聯絡方式）：登入後才看得到
create policy factories_read on public.factories for select to authenticated using (true);
create policy factories_add on public.factories for insert to authenticated with check (owner = auth.uid());
create policy factories_del on public.factories for delete to authenticated using (owner = auth.uid());

-- 報價：只有出價者本人與該需求的買家看得到；不能對自己的需求出價
create policy bids_read on public.bids for select to authenticated using (
  owner = auth.uid()
  or exists (select 1 from public.demands d where d.id = demand_id and d.owner = auth.uid())
);
create policy bids_add on public.bids for insert to authenticated with check (
  owner = auth.uid()
  and exists (select 1 from public.demands d where d.id = demand_id and d.owner <> auth.uid())
);
create policy bids_del on public.bids for delete to authenticated using (owner = auth.uid());
