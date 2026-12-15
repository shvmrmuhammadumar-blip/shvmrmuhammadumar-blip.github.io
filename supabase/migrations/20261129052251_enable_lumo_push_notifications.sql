-- LUMO native push token registration.
-- The authenticated client may read/delete only its own tokens.
-- Token creation is handled by a SECURITY DEFINER RPC to avoid broad INSERT grants.

create schema if not exists extensions;
create extension if not exists pg_net with schema extensions;

create table if not exists public.user_push_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  expo_push_token text not null unique,
  platform text not null check (platform in ('ios', 'android')),
  locale text not null default 'uz'
    check (locale in ('uz', 'en', 'ru')),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.user_push_tokens enable row level security;

revoke all on table public.user_push_tokens from anon;
grant select, delete on table public.user_push_tokens to authenticated;

drop policy if exists "Users can read their own push tokens"
  on public.user_push_tokens;
create policy "Users can read their own push tokens"
  on public.user_push_tokens
  for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can delete their own push tokens"
  on public.user_push_tokens;
create policy "Users can delete their own push tokens"
  on public.user_push_tokens
  for delete to authenticated
  using (auth.uid() = user_id);

create or replace function public.register_lumo_push_token(
  p_token text,
  p_platform text,
  p_locale text default 'uz'
)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_token is null or length(p_token) < 20 or length(p_token) > 512 then
    raise exception 'Invalid push token';
  end if;

  if p_platform not in ('ios', 'android') then
    raise exception 'Unsupported platform';
  end if;

  if p_locale not in ('uz', 'en', 'ru') then
    raise exception 'Unsupported locale';
  end if;

  insert into public.user_push_tokens (
    user_id, expo_push_token, platform, locale, last_seen_at
  )
  values (
    v_user_id, p_token, p_platform, p_locale, now()
  )
  on conflict (expo_push_token) do update
  set
    user_id = excluded.user_id,
    platform = excluded.platform,
    locale = excluded.locale,
    last_seen_at = now();
end;
$function$;

revoke all on function public.register_lumo_push_token(text, text, text)
  from public, anon;
grant execute on function public.register_lumo_push_token(text, text, text)
  to authenticated;
