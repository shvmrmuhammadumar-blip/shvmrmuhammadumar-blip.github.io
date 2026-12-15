alter table public.gift_collections
  add column if not exists expires_at timestamptz;

update public.gift_collections
set expires_at = '2026-11-28 00:00:00+05'::timestamptz
where slug = 'thanksgiving-turkey-day-2026'
  and expires_at is null;
