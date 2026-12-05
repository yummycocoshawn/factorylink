-- 編輯功能：只能修改自己的資料，且只能改內容欄位
grant update (title, place, detail) on public.demands to authenticated;
grant update (title, place, detail, contact) on public.factories to authenticated;
grant update (title, place, detail, start_date, end_date) on public.capacities to authenticated;
create policy demands_edit on public.demands for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy factories_edit on public.factories for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
create policy capacities_edit on public.capacities for update to authenticated using (owner = auth.uid()) with check (owner = auth.uid());
