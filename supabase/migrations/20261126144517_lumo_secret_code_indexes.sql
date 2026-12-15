create index if not exists lumo_secret_codes_gift_idx
  on public.lumo_secret_codes (gift_id)
  where gift_id is not null;

create index if not exists lumo_secret_codes_created_by_idx
  on public.lumo_secret_codes (created_by)
  where created_by is not null;

create index if not exists lumo_secret_codes_revoked_by_idx
  on public.lumo_secret_codes (revoked_by)
  where revoked_by is not null;

create index if not exists lumo_secret_code_redemptions_gift_idx
  on public.lumo_secret_code_redemptions (gift_id)
  where gift_id is not null;