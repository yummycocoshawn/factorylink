-- 公開工廠名單、身分驗證、工廠照片（只新增，不移除任何既有規則或資料）

-- 1. 訪客可看工廠基本資料；聯絡方式欄位不開放
alter table public.factories add column verified boolean not null default false;
grant select (id, owner, title, place, detail, equipment, certs, verified, created_at) on public.factories to anon;
create policy factories_read_public on public.factories for select to anon using (true);

-- 2. 驗證標章只能由管理者在後台勾選；新增或改名一律回到未驗證
create function public.guard_verified() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or old.title is distinct from new.title then
    new.verified := false;
  end if;
  return new;
end $$;
create trigger factories_guard before insert or update on public.factories
  for each row execute function public.guard_verified();

create table public.factory_verifications (
  factory_id bigint primary key references public.factories on delete cascade,
  owner uuid not null default auth.uid() references auth.users on delete cascade,
  company text not null check (char_length(company) between 1 and 100),
  tax_id text not null check (tax_id ~ '^[0-9]{8}$'),
  created_at timestamptz not null default now()
);
alter table public.factory_verifications enable row level security;
grant select, insert, delete on public.factory_verifications to authenticated;
create policy verifications_own on public.factory_verifications for all to authenticated
  using (owner = auth.uid())
  with check (owner = auth.uid()
    and exists (select 1 from public.factories f where f.id = factory_id and f.owner = auth.uid()));

-- 3. 工廠照片：公開讀取；只能上傳、刪除自己工廠資料夾內的檔案
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('factory-photos', 'factory-photos', true, 2097152, array['image/jpeg']);
create policy photos_read on storage.objects for select using (bucket_id = 'factory-photos');
create policy photos_add on storage.objects for insert to authenticated with check (
  bucket_id = 'factory-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.factories f
    where f.id::text = (storage.foldername(objects.name))[2] and f.owner = auth.uid())
);
create policy photos_del on storage.objects for delete to authenticated using (
  bucket_id = 'factory-photos' and (storage.foldername(name))[1] = auth.uid()::text
);
