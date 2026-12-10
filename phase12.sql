-- 認證通過後才能使用互動功能。瀏覽公開清單、送認證、刪除自己的資料不受限
-- （只加限制規則與函式，不改任何資料）

-- 1. 修改、收藏、圖面申請、評價、工廠驗證、傳訊息
create policy demands_edit_ok on public.demands as restrictive for update to authenticated using (public.can_trade());
create policy factories_edit_ok on public.factories as restrictive for update to authenticated using (public.can_trade());
create policy capacities_edit_ok on public.capacities as restrictive for update to authenticated using (public.can_trade());
create policy favorites_ok on public.favorites as restrictive for insert to authenticated with check (public.can_trade());
create policy access_ask_ok on public.drawing_access as restrictive for insert to authenticated with check (public.can_trade());
create policy access_decide_ok on public.drawing_access as restrictive for update to authenticated using (public.can_trade());
create policy reviews_ok on public.reviews as restrictive for insert to authenticated with check (public.can_trade());
create policy verify_factory_ok on public.factory_verifications as restrictive for insert to authenticated with check (public.can_trade());
create policy messages_send_ok on public.messages as restrictive for insert to authenticated with check (public.can_trade());

-- 2. 看別人傳來的報價、洽詢、訊息（自己送出的仍看得到，才能撤回）
create policy bids_read_ok on public.bids as restrictive for select to authenticated using (owner = auth.uid() or public.can_trade());
create policy inquiries_read_ok on public.inquiries as restrictive for select to authenticated using (owner = auth.uid() or public.can_trade());
create policy messages_read_ok on public.messages as restrictive for select to authenticated using (sender = auth.uid() or public.can_trade());

-- 3. 開新對話與 AI 提問
create function public.require_company() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.can_trade() then
    raise exception '完成公司認證後才能使用';
  end if;
  return new;
end $$;
revoke execute on function public.require_company() from public, anon, authenticated;
create trigger chats_need_company before insert on public.chats for each row execute function public.require_company();
create trigger ai_need_company before insert or update on public.ai_usage for each row execute function public.require_company();

-- 4. 檔案：公司證明與公開的工廠照片之外，只能存取自己上傳的
create policy files_read_ok on storage.objects as restrictive for select to authenticated using (
  bucket_id in ('qualifications', 'factory-photos')
  or (storage.foldername(name))[1] = auth.uid()::text
  or (storage.foldername(name))[2] = auth.uid()::text
  or public.can_trade());
create policy files_add_ok on storage.objects as restrictive for insert to authenticated with check (
  bucket_id = 'qualifications' or public.can_trade());

-- 5. 工廠聯絡方式改由函式提供：本人或已認證會員才拿得到
create function public.factory_contacts(p_ids bigint[]) returns table (id bigint, contact text)
language sql stable security definer set search_path = '' as $$
  select f.id, f.contact from public.factories f
  where f.id = any(p_ids) and (f.owner = auth.uid() or public.can_trade())
$$;
revoke execute on function public.factory_contacts(bigint[]) from public, anon;
grant execute on function public.factory_contacts(bigint[]) to authenticated;
revoke select on public.factories from authenticated;
grant select (id, owner, title, place, detail, equipment, certs, verified, created_at, founded, staff, moq, lead_days)
  on public.factories to authenticated;
