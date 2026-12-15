grant insert, update, delete
  on public.lumo_coin_packages, public.lumo_monetization_settings
  to authenticated;

notify pgrst, 'reload schema';
