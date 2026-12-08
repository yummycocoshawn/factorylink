-- AI 助理用量上限：只記每人每天的次數，不存問答內容（只新增）
create table public.ai_usage (
  owner uuid not null references auth.users on delete cascade,
  day date not null,
  n int not null default 0,
  primary key (owner, day)
);
alter table public.ai_usage enable row level security;
-- 不給任何直接存取權限，只能透過下面的函式累加

-- 回傳今天剩餘次數；-1 代表超過每人 20 次或全站 300 次
create function public.ai_take() returns int language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); today date := (now() at time zone 'Asia/Taipei')::date; used int;
begin
  if me is null then raise exception '請先登入'; end if;
  if (select coalesce(sum(u.n), 0) from public.ai_usage u where u.day = today) >= 300 then return -1; end if;
  insert into public.ai_usage as u (owner, day, n) values (me, today, 1)
    on conflict (owner, day) do update set n = u.n + 1 where u.n < 20
    returning u.n into used;
  if used is null then return -1; end if;
  return 20 - used;
end $$;
revoke execute on function public.ai_take() from public, anon;
grant execute on function public.ai_take() to authenticated;
