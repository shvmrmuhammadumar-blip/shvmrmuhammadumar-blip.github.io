drop policy if exists lumo_coin_packages_manage
  on public.lumo_coin_packages;

drop policy if exists lumo_coin_packages_insert
  on public.lumo_coin_packages;
create policy lumo_coin_packages_insert
  on public.lumo_coin_packages
  for insert to authenticated
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_coin_packages_update
  on public.lumo_coin_packages;
create policy lumo_coin_packages_update
  on public.lumo_coin_packages
  for update to authenticated
  using (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  )
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_coin_packages_delete
  on public.lumo_coin_packages;
create policy lumo_coin_packages_delete
  on public.lumo_coin_packages
  for delete to authenticated
  using (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_monetization_settings_manage
  on public.lumo_monetization_settings;

drop policy if exists lumo_monetization_settings_insert
  on public.lumo_monetization_settings;
create policy lumo_monetization_settings_insert
  on public.lumo_monetization_settings
  for insert to authenticated
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_monetization_settings_update
  on public.lumo_monetization_settings;
create policy lumo_monetization_settings_update
  on public.lumo_monetization_settings
  for update to authenticated
  using (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  )
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

revoke delete on public.lumo_monetization_settings from authenticated;

create index if not exists lumo_coin_purchase_orders_package_idx
  on public.lumo_coin_purchase_orders (package_id);

notify pgrst, 'reload schema';
