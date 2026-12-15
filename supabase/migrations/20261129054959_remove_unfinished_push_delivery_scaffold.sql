drop trigger if exists send_lumo_notification_push on public.notifications;
drop function if exists public.dispatch_lumo_notification_push();
drop function if exists public.register_lumo_push_token(text, text, text);
drop table if exists public.user_push_tokens;
drop extension if exists pg_net;
