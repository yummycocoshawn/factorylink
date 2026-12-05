-- 閒置產能交易市場（在 schema.sql 之後執行一次）
create table public.capacities (
  id bigint generated always as identity primary key,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  place text not null check (char_length(place) between 1 and 50),
  detail text not null check (char_length(detail) between 1 and 2000),
  start_date date not null,
  end_date date not null check (end_date >= start_date),
  created_at timestamptz not null default now()
);
create table public.inquiries (
  id bigint generated always as identity primary key,
  capacity_id bigint not null references public.capacities on delete cascade,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  message text not null check (char_length(message) between 1 and 1000),
  contact text not null check (char_length(contact) between 1 and 200),
  created_at timestamptz not null default now()
);
alter table public.capacities enable row level security;
alter table public.inquiries enable row level security;
grant select on public.capacities to anon;
grant select, insert, delete on public.capacities, public.inquiries to authenticated;
create policy capacities_read on public.capacities for select using (true);
create policy capacities_add on public.capacities for insert to authenticated with check (owner = auth.uid());
create policy capacities_del on public.capacities for delete to authenticated using (owner = auth.uid());
-- 洽詢：只有送出者與該產能的工廠看得到
create policy inquiries_read on public.inquiries for select to authenticated using (
  owner = auth.uid()
  or exists (select 1 from public.capacities c where c.id = capacity_id and c.owner = auth.uid())
);
create policy inquiries_add on public.inquiries for insert to authenticated with check (
  owner = auth.uid()
  and exists (select 1 from public.capacities c where c.id = capacity_id and c.owner <> auth.uid())
);
create policy inquiries_del on public.inquiries for delete to authenticated using (owner = auth.uid());
