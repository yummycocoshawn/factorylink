-- 記錄需求修改時間（由資料庫自動寫入，使用者無法自行更改）
alter table public.demands add column updated_at timestamptz;
create function public.touch_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger demands_touch before update on public.demands
  for each row when (old.title is distinct from new.title or old.place is distinct from new.place or old.detail is distinct from new.detail)
  execute function public.touch_updated_at();
-- 新增資料時不允許自行指定修改時間
create function public.clear_updated_at() returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := null;
  return new;
end $$;
create trigger demands_clear before insert on public.demands for each row execute function public.clear_updated_at();
