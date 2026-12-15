update public.lumo_secret_codes
set max_redemptions = null,
    updated_at = now()
where max_redemptions is not null;
