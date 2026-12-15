create or replace function public.get_lumo_secret_code_stats()
returns jsonb
language sql
security definer
set search_path = ''
as $function$
  select pg_catalog.jsonb_build_object(
    'total_codes',
    (select count(*)::bigint from public.lumo_secret_codes),
    'active_codes',
    (
      select count(*)::bigint
      from public.lumo_secret_codes c
      where c.is_active
        and c.revoked_at is null
        and (c.expires_at is null or c.expires_at > now())
        and (c.max_redemptions is null or c.redemption_count < c.max_redemptions)
    ),
    'total_redemptions',
    (select count(*)::bigint from public.lumo_secret_code_redemptions),
    'total_coins_awarded',
    (select coalesce(sum(r.coins_awarded), 0)::bigint from public.lumo_secret_code_redemptions r),
    'total_gifts_awarded',
    (
      select count(*)::bigint
      from public.lumo_secret_code_redemptions r
      where r.gift_inventory_id is not null
    )
  );
$function$;

revoke all on function public.get_lumo_secret_code_stats()
  from public, anon, authenticated;

grant execute on function public.get_lumo_secret_code_stats()
  to service_role;

notify pgrst, 'reload schema';