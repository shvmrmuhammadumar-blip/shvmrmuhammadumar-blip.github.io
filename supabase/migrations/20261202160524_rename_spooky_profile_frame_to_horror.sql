begin;

alter table public.profile_frame_catalog
  drop constraint if exists profile_frame_catalog_slug_check;

alter table public.profile_frame_catalog
  drop constraint if exists profile_frame_catalog_frame_type_check;

update public.profile_frame_catalog
set slug = 'horror',
    title = 'Horror',
    description = 'A cursed obsidian ring split by pulsing crimson fissures.',
    frame_type = 'horror',
    is_active = true,
    sort_order = 3,
    updated_at = now()
where slug = 'spooky';

alter table public.profile_frame_catalog
  add constraint profile_frame_catalog_slug_check
  check (slug in ('water-flow', 'fire-flow', 'horror'));

alter table public.profile_frame_catalog
  add constraint profile_frame_catalog_frame_type_check
  check (frame_type in ('water_flow', 'fire_flow', 'horror'));

notify pgrst, 'reload schema';

commit;
