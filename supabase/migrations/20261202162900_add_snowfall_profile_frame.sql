begin;

alter table public.profile_frame_catalog
  drop constraint if exists profile_frame_catalog_slug_check;

alter table public.profile_frame_catalog
  add constraint profile_frame_catalog_slug_check
  check (slug in ('water-flow', 'fire-flow', 'horror', 'spooky', 'snowfall'));

alter table public.profile_frame_catalog
  drop constraint if exists profile_frame_catalog_frame_type_check;

alter table public.profile_frame_catalog
  add constraint profile_frame_catalog_frame_type_check
  check (frame_type in ('water_flow', 'fire_flow', 'horror', 'spooky', 'snowfall'));

insert into public.profile_frame_catalog (
  slug, title, description, coin_price, frame_type, is_active, sort_order
)
values (
  'snowfall',
  'Snowfall',
  'A frosted silver halo with drifting snow crystals and a clear ice-glass shimmer.',
  2450,
  'snowfall',
  true,
  5
)
on conflict (slug) do update
set title = excluded.title,
    description = excluded.description,
    coin_price = excluded.coin_price,
    frame_type = excluded.frame_type,
    is_active = true,
    sort_order = excluded.sort_order,
    updated_at = now();

notify pgrst, 'reload schema';

commit;
