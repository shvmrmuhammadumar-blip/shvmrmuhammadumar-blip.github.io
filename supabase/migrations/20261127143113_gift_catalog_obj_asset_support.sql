-- Allow LUMO gift catalog assets to use GLB or OBJ.
-- Existing GLB rows keep their current format and paths.

alter table public.gift_catalog
  drop constraint if exists gift_catalog_asset_format_check,
  add constraint gift_catalog_asset_format_check
    check (asset_format in ('glb', 'obj')),
  drop constraint if exists gift_catalog_asset_path_check,
  add constraint gift_catalog_asset_path_check
    check (
      (
        asset_format = 'glb'
        and asset_path ~ '^catalog/[a-z0-9_-]+/[^/]+[.]glb$'
      )
      or
      (
        asset_format = 'obj'
        and asset_path ~* '^catalog/[a-z0-9_-]+/[a-z0-9]+/model/[^/]+[.]obj$'
      )
    );
