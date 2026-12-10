-- 公司資質：通過審核才能發布與交易（只新增，不移除任何既有規則或資料）

-- 1. 登記欄位與證明文件
alter table public.buyer_verifications
  add column contact_name text not null default '' check (char_length(contact_name) <= 50),
  add column phone text not null default '' check (char_length(phone) <= 30),
  add column address text not null default '' check (char_length(address) <= 200),
  add column business text not null default '' check (char_length(business) <= 500),
  add column doc text not null default ''
    check (doc = '' or doc ~ ('^' || owner::text || '/[0-9]+\.(pdf|jpg|png)$'));
grant insert (contact_name, phone, address, business, doc) on public.buyer_verifications to authenticated;
-- 新申請一定要填完整
create policy company_complete on public.buyer_verifications as restrictive for insert to authenticated
  with check (btrim(contact_name) <> '' and btrim(phone) <> '' and btrim(address) <> '' and btrim(business) <> '' and doc <> '');
create policy company_admin_read on public.buyer_verifications for select to authenticated using (public.is_admin());

-- 2. 證明文件：非公開，只有本人和管理者看得到
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('qualifications', 'qualifications', false, 5242880, array['application/pdf', 'image/jpeg', 'image/png']);
create policy qual_read on storage.objects for select to authenticated using (
  bucket_id = 'qualifications' and ((storage.foldername(objects.name))[1] = auth.uid()::text or public.is_admin()));
create policy qual_add on storage.objects for insert to authenticated with check (
  bucket_id = 'qualifications' and (storage.foldername(objects.name))[1] = auth.uid()::text);
create policy qual_del on storage.objects for delete to authenticated using (
  bucket_id = 'qualifications' and (storage.foldername(objects.name))[1] = auth.uid()::text);

-- 3. 通過審核（或管理者）才能新增需求、工廠、產能、報價、洽詢；瀏覽與修改舊資料不受影響
create function public.can_trade() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() or exists (
    select 1 from public.buyer_verifications b where b.owner = auth.uid() and b.status = 'approved')
$$;
revoke execute on function public.can_trade() from public, anon;
grant execute on function public.can_trade() to authenticated;
create policy demands_need_company on public.demands as restrictive for insert to authenticated with check (public.can_trade());
create policy factories_need_company on public.factories as restrictive for insert to authenticated with check (public.can_trade());
create policy capacities_need_company on public.capacities as restrictive for insert to authenticated with check (public.can_trade());
create policy bids_need_company on public.bids as restrictive for insert to authenticated with check (public.can_trade());
create policy inquiries_need_company on public.inquiries as restrictive for insert to authenticated with check (public.can_trade());
