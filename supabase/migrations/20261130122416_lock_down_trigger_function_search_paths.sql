-- Trigger/helper functions below use schema-qualified application objects and
-- qualified extension APIs. Fixing search_path avoids object shadowing without
-- changing trigger behavior, function bodies or grants.

alter function public.assign_live_session_code() set search_path = '';
alter function public.dispatch_lumo_notification_push() set search_path = '';
alter function public.enforce_live_user_ban() set search_path = '';
alter function public.generate_live_session_code() set search_path = '';
alter function public.handle_new_user() set search_path = '';
alter function public.is_live_user_banned(uuid) set search_path = '';
alter function public.notify_new_follow() set search_path = '';
alter function public.notify_post_comment() set search_path = '';
alter function public.notify_post_like() set search_path = '';
