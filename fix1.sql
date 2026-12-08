-- 會員新增資料時，發布時間一律用資料庫的現在時間（只新增，不改既有資料）
create function public.force_created_at() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.created_at := now();
  end if;
  return new;
end $$;
create trigger demands_created before insert on public.demands for each row execute function public.force_created_at();
create trigger factories_created before insert on public.factories for each row execute function public.force_created_at();
create trigger capacities_created before insert on public.capacities for each row execute function public.force_created_at();
create trigger bids_created before insert on public.bids for each row execute function public.force_created_at();
create trigger inquiries_created before insert on public.inquiries for each row execute function public.force_created_at();
create trigger verifications_created before insert on public.factory_verifications for each row execute function public.force_created_at();
