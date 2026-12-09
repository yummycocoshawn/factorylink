-- 聊天：收回自己的訊息、從自己的清單移除對話（只新增，不移除任何既有規則或資料）

-- 1. 只能收回自己傳的訊息
grant delete on public.messages to authenticated;
create policy messages_del on public.messages for delete to authenticated using (sender = auth.uid());

-- 2. 移除對話：只對自己隱藏；對方有新訊息時會重新出現
create table public.chat_hidden (
  chat_id bigint not null references public.chats on delete cascade,
  member uuid not null default auth.uid() references auth.users on delete cascade,
  hidden_at timestamptz not null default now(),
  primary key (chat_id, member)
);
alter table public.chat_hidden enable row level security;
grant select on public.chat_hidden to authenticated;
create policy chat_hidden_own on public.chat_hidden for select to authenticated using (member = auth.uid());

create function public.hide_chat(p_chat bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.chats c where c.id = p_chat and auth.uid() in (c.a, c.b)) then
    raise exception '無法移除這個對話';
  end if;
  insert into public.chat_hidden (chat_id, member) values (p_chat, auth.uid())
    on conflict (chat_id, member) do update set hidden_at = now();
end $$;
revoke execute on function public.hide_chat(bigint) from public, anon;
grant execute on function public.hide_chat(bigint) to authenticated;
