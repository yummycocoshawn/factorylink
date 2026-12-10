-- 買賣雙方認證與管理者審核（只新增，不移除任何既有規則或資料）

-- 1. 管理者名單：只能在後台新增，網站上無法讀取或修改
create table public.admins (user_id uuid primary key references auth.users on delete cascade);
alter table public.admins enable row level security;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid())
$$;

-- 2. 買家認證申請：只能送公司名稱與統編，狀態只有管理者能改
create table public.buyer_verifications (
  owner uuid primary key default auth.uid() references auth.users on delete cascade,
  company text not null check (char_length(btrim(company)) between 1 and 100),
  tax_id text not null check (tax_id ~ '^[0-9]{8}$'),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now()
);
alter table public.buyer_verifications enable row level security;
grant select, delete on public.buyer_verifications to authenticated;
grant insert (company, tax_id) on public.buyer_verifications to authenticated;
create policy buyer_verifications_own on public.buyer_verifications for all to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

-- 3. 工廠認證加上審核狀態；會員送件一律是待審核
alter table public.factory_verifications
  add column status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  add column note text not null default '' check (char_length(note) <= 200);
create function public.force_pending() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.status := 'pending';
    new.note := '';
  end if;
  return new;
end $$;
create trigger verifications_pending before insert on public.factory_verifications
  for each row execute function public.force_pending();
-- 已在後台勾選驗證過的工廠，申請狀態同步為通過
update public.factory_verifications v set status = 'approved'
  from public.factories f where f.id = v.factory_id and f.verified;

-- 4. 公開的買家信用資訊：只有是否認證、成交案件數，不含公司名稱與統編
create function public.buyer_trust() returns table (owner uuid, verified boolean, deals bigint)
language sql stable security definer set search_path = '' as $$
  with v as (select b.owner from public.buyer_verifications b where b.status = 'approved'),
  n as (
    select d.owner, count(*) as deals from public.demands d
    where d.status in ('matched', 'done') and exists (select 1 from public.bids q where q.demand_id = d.id)
    group by d.owner
  )
  select coalesce(v.owner, n.owner), v.owner is not null, coalesce(n.deals, 0)
  from v full join n on n.owner = v.owner
$$;
grant execute on function public.buyer_trust() to anon, authenticated;

-- 5. 管理者審核
create function public.admin_verifications()
returns table (kind text, ref text, label text, company text, tax_id text, status text, note text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  return query
    select 'factory'::text, v.factory_id::text, f.title, v.company, v.tax_id,
      case when v.status = 'approved' and not f.verified then 'pending' else v.status end, v.note, v.created_at
    from public.factory_verifications v join public.factories f on f.id = v.factory_id
    union all
    select 'buyer'::text, b.owner::text, u.email::text, b.company, b.tax_id, b.status, b.note, b.created_at
    from public.buyer_verifications b join auth.users u on u.id = b.owner
    order by 8 desc;
end $$;

create function public.admin_decide(p_kind text, p_ref text, p_approve boolean, p_note text default '') returns void
language plpgsql security definer set search_path = '' as $$
declare s text := case when p_approve then 'approved' else 'rejected' end;
begin
  if not public.is_admin() then raise exception '只有管理者可以使用'; end if;
  if p_kind = 'factory' then
    update public.factory_verifications set status = s, note = left(coalesce(p_note, ''), 200) where factory_id = p_ref::bigint;
    if not found then raise exception '找不到這筆申請'; end if;
    update public.factories set verified = p_approve where id = p_ref::bigint;
  elsif p_kind = 'buyer' then
    update public.buyer_verifications set status = s, note = left(coalesce(p_note, ''), 200) where owner = p_ref::uuid;
    if not found then raise exception '找不到這筆申請'; end if;
  else
    raise exception '類型不正確';
  end if;
end $$;

revoke execute on function public.is_admin(), public.admin_verifications(), public.admin_decide(text, text, boolean, text) from public, anon;
grant execute on function public.is_admin(), public.admin_verifications(), public.admin_decide(text, text, boolean, text) to authenticated;
