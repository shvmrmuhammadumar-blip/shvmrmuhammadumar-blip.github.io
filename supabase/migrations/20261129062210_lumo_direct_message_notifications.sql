begin;

create or replace function public.notify_direct_message()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_muted boolean := false;
  v_in_app_enabled boolean := true;
begin
  if new.sender_id is null
    or new.receiver_id is null
    or new.sender_id = new.receiver_id then
    return new;
  end if;

  select exists (
    select 1
    from public.conversation_preferences cp
    where cp.user_id = new.receiver_id
      and cp.other_user_id = new.sender_id
      and cp.is_muted = true
      and (cp.muted_until is null or cp.muted_until > now())
  ) into v_muted;

  if v_muted then
    return new;
  end if;

  select coalesce(np.in_app_alerts_enabled, true)
    into v_in_app_enabled
    from public.notification_preferences np
    where np.user_id = new.receiver_id;

  if not coalesce(v_in_app_enabled, true) then
    return new;
  end if;

  insert into public.notifications (
    user_id,
    actor_id,
    type,
    is_read,
    created_at
  )
  values (
    new.receiver_id,
    new.sender_id,
    'message',
    false,
    new.created_at
  );

  return new;
end;
$$;

revoke all on function public.notify_direct_message() from public, anon, authenticated;

drop trigger if exists notify_direct_message on public.messages;
create trigger notify_direct_message
  after insert on public.messages
  for each row execute function public.notify_direct_message();

commit;
