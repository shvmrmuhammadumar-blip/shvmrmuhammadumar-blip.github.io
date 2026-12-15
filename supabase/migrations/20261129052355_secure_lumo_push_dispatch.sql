-- Secure dispatch of database notifications to the existing push Edge Function.
-- The service-role JWT is read only inside Postgres from Supabase Vault.

create or replace function public.dispatch_lumo_notification_push()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_service_role_key text;
begin
  select decrypted_secret
    into v_service_role_key
  from vault.decrypted_secrets
  where name = 'lumo_service_role_key'
  limit 1;

  -- A missing secret must never block the original like, comment, or follow.
  if v_service_role_key is null or length(v_service_role_key) < 40 then
    raise warning 'LUMO push delivery is not configured: add lumo_service_role_key to Supabase Vault.';
    return new;
  end if;

  perform net.http_post(
    url := 'https://xauicgetasmeubhlhfaw.supabase.co/functions/v1/send-push-notification',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || v_service_role_key
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'schema', 'public',
      'table', 'notifications',
      'record', to_jsonb(new)
    )
  );

  return new;
exception
  when others then
    raise warning 'LUMO push dispatch failed; in-app notification was preserved.';
    return new;
end;
$function$;

revoke all on function public.dispatch_lumo_notification_push()
  from public, anon, authenticated;

drop trigger if exists send_lumo_notification_push on public.notifications;
create trigger send_lumo_notification_push
  after insert on public.notifications
  for each row
  execute function public.dispatch_lumo_notification_push();
