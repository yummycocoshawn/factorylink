-- 需求圖面：只有買家本人和他同意的會員看得到（只新增，不移除任何既有規則或資料）
create table public.drawing_access (
  demand_id bigint not null references public.demands on delete cascade,
  requester uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check (char_length(name) between 1 and 100),
  approved boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (demand_id, requester)
);
alter table public.drawing_access enable row level security;
grant select, delete on public.drawing_access to authenticated;
grant insert (demand_id, name) on public.drawing_access to authenticated;
grant update (approved) on public.drawing_access to authenticated;
create policy access_read on public.drawing_access for select to authenticated using (
  requester = auth.uid() or exists (select 1 from public.demands d where d.id = demand_id and d.owner = auth.uid()));
create policy access_ask on public.drawing_access for insert to authenticated with check (
  requester = auth.uid() and not approved
  and exists (select 1 from public.demands d where d.id = demand_id and d.owner <> auth.uid()));
create policy access_decide on public.drawing_access for update to authenticated using (
  exists (select 1 from public.demands d where d.id = demand_id and d.owner = auth.uid()));
create policy access_remove on public.drawing_access for delete to authenticated using (
  requester = auth.uid() or exists (select 1 from public.demands d where d.id = demand_id and d.owner = auth.uid()));

-- 非公開儲存區；路徑為 買家id/需求id/檔名
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('drawings', 'drawings', false, 5242880, array['application/pdf','image/jpeg','image/png']);
create policy drawings_read on storage.objects for select to authenticated using (
  bucket_id = 'drawings' and (
    (storage.foldername(objects.name))[1] = auth.uid()::text
    or exists (select 1 from public.drawing_access a join public.demands d on d.id = a.demand_id
      where a.requester = auth.uid() and a.approved
      and d.id::text = (storage.foldername(objects.name))[2]
      and d.owner::text = (storage.foldername(objects.name))[1])));
create policy drawings_add on storage.objects for insert to authenticated with check (
  bucket_id = 'drawings' and (storage.foldername(objects.name))[1] = auth.uid()::text
  and exists (select 1 from public.demands d
    where d.id::text = (storage.foldername(objects.name))[2] and d.owner = auth.uid()));
create policy drawings_del on storage.objects for delete to authenticated using (
  bucket_id = 'drawings' and (storage.foldername(objects.name))[1] = auth.uid()::text);

-- 只公開每則需求有幾個圖面檔，不公開檔名或內容
create function public.drawing_counts() returns table (demand_id bigint, files bigint)
  language sql stable security definer set search_path = '' as $$
  select d.id, count(*) from storage.objects o
  join public.demands d on d.id::text = (storage.foldername(o.name))[2] and d.owner::text = (storage.foldername(o.name))[1]
  where o.bucket_id = 'drawings' group by d.id $$;
revoke execute on function public.drawing_counts() from public;
grant execute on function public.drawing_counts() to authenticated;
