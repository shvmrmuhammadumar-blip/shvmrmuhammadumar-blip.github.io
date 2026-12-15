-- Channel write RPCs require an authenticated user and a fixed, empty search path.
-- All application relations and application functions are schema-qualified below.

create or replace function public.create_channel(
  p_name text,
  p_slug text,
  p_description text default null,
  p_avatar_url text default null,
  p_is_public boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_owner_username text;
  v_full_username text;
  v_channel_id uuid;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Invalid channel name';
  end if;

  if p_slug is null or p_slug !~ '^[a-z0-9_]{1,30}$' then
    raise exception 'Channel slug must be 1-30 lowercase letters, numbers or underscores';
  end if;

  select username into v_owner_username
  from public.profiles
  where id = v_user_id;

  if v_owner_username is null then
    raise exception 'User profile not found';
  end if;

  v_full_username := v_owner_username || '-' || p_slug;

  if char_length(v_full_username) > 61 then
    raise exception 'Combined username is too long';
  end if;

  insert into public.channels(name, username, description, avatar_url, is_public, owner_id)
  values (
    btrim(p_name),
    v_full_username,
    nullif(btrim(p_description), ''),
    p_avatar_url,
    coalesce(p_is_public, true),
    v_user_id
  )
  returning id into v_channel_id;

  insert into public.channel_members(channel_id, user_id, role)
  values (v_channel_id, v_user_id, 'owner');

  return v_channel_id;
end;
$function$;

create or replace function public.delete_channel(p_channel_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
begin
  select owner_id into v_owner_id
  from public.channels
  where id = p_channel_id;

  if v_owner_id is null then
    raise exception 'Channel not found';
  end if;

  if v_owner_id is distinct from auth.uid()
     and not public.is_platform_developer() then
    raise exception 'Only the channel owner or Lumo Developer can delete this channel';
  end if;

  delete from public.channels where id = p_channel_id;
end;
$function$;

create or replace function public.update_channel_details(
  p_channel_id uuid,
  p_name text,
  p_slug text,
  p_description text,
  p_avatar_url text,
  p_is_public boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_owner_id uuid;
  v_owner_username text;
  v_full_username text;
begin
  if not public.is_channel_admin(p_channel_id) then
    raise exception 'Only channel admins can update channel details';
  end if;

  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'Invalid channel name';
  end if;

  if p_slug is null or p_slug !~ '^[a-z0-9_]{1,30}$' then
    raise exception 'Invalid channel slug';
  end if;

  select c.owner_id into v_owner_id
  from public.channels c
  where c.id = p_channel_id;

  select p.username into v_owner_username
  from public.profiles p
  where p.id = v_owner_id;

  if v_owner_username is null then
    raise exception 'Channel owner profile not found';
  end if;

  v_full_username := v_owner_username || '-' || p_slug;

  update public.channels
  set name = btrim(p_name),
      username = v_full_username,
      description = nullif(btrim(p_description), ''),
      avatar_url = p_avatar_url,
      is_public = coalesce(p_is_public, true),
      updated_at = now()
  where id = p_channel_id;
end;
$function$;

revoke all on function public.create_channel(text, text, text, text, boolean) from public, anon;
revoke all on function public.delete_channel(uuid) from public, anon;
revoke all on function public.update_channel_details(uuid, text, text, text, text, boolean) from public, anon;

grant execute on function public.create_channel(text, text, text, text, boolean) to authenticated, service_role;
grant execute on function public.delete_channel(uuid) to authenticated, service_role;
grant execute on function public.update_channel_details(uuid, text, text, text, text, boolean) to authenticated, service_role;
