-- 聊天傳圖片：只有對話雙方看得到（只新增，不移除任何既有規則或資料）

-- 路徑固定為 對話id/傳送者id/數字.jpg，不能指向別人的檔案
alter table public.messages add column image text
  check (image is null or image ~ ('^' || chat_id::text || '/' || sender::text || '/[0-9]+\.jpg$'));
grant insert (image) on public.messages to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('chat-images', 'chat-images', false, 2097152, array['image/jpeg']);

-- 是否為對話成員，且在這個對話的上傳數未超過 50
create function public.chat_can_upload(p_chat text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.chats c where c.id::text = p_chat and auth.uid() in (c.a, c.b))
    and (select count(*) from storage.objects o where o.bucket_id = 'chat-images'
      and o.name like p_chat || '/' || auth.uid()::text || '/%') < 50
$$;
revoke execute on function public.chat_can_upload(text) from public, anon;
grant execute on function public.chat_can_upload(text) to authenticated;

create policy chatimg_read on storage.objects for select to authenticated using (
  bucket_id = 'chat-images' and exists (select 1 from public.chats c
    where c.id::text = (storage.foldername(objects.name))[1] and auth.uid() in (c.a, c.b)));
create policy chatimg_add on storage.objects for insert to authenticated with check (
  bucket_id = 'chat-images' and (storage.foldername(objects.name))[2] = auth.uid()::text
  and public.chat_can_upload((storage.foldername(objects.name))[1]));
create policy chatimg_del on storage.objects for delete to authenticated using (
  bucket_id = 'chat-images' and (storage.foldername(objects.name))[2] = auth.uid()::text);
