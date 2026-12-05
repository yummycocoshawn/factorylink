-- 案件狀態與需求標準欄位（只新增，不移除任何既有規則或資料）
alter table public.demands
  add column status text not null default 'open' check (status in ('open','talking','matched','done','cancelled')),
  add column process text not null default '' check (char_length(process) <= 30),
  add column material text not null default '' check (char_length(material) <= 30),
  add column quantity int check (quantity > 0),
  add column budget bigint check (budget > 0);
grant update (status, process, material, quantity, budget) on public.demands to authenticated;

-- 只有「開放報價」或「洽談中」的需求可以報價
create policy bids_only_active on public.bids as restrictive for insert to authenticated with check (
  exists (select 1 from public.demands d where d.id = demand_id and d.status in ('open','talking'))
);

-- 修改新欄位也要記錄修改時間
create trigger demands_touch_fields before update on public.demands
  for each row when (old.process is distinct from new.process or old.material is distinct from new.material
    or old.quantity is distinct from new.quantity or old.budget is distinct from new.budget)
  execute function public.touch_updated_at();
