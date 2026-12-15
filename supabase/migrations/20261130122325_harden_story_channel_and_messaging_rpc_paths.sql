-- Each function below was inspected. Relations, application functions and auth
-- helpers are explicitly schema-qualified, so the empty path prevents shadowing
-- without changing application behavior or ACLs.

alter function public.can_interact_with_story(uuid, text) set search_path = '';
alter function public.can_publish_channel(uuid) set search_path = '';
alter function public.can_view_channel(uuid) set search_path = '';
alter function public.can_view_story(uuid) set search_path = '';
alter function public.edit_own_message(uuid, text) set search_path = '';
alter function public.get_story_interaction_permissions(uuid) set search_path = '';
alter function public.is_channel_member(uuid) set search_path = '';
alter function public.is_channel_owner(uuid) set search_path = '';
alter function public.is_chat_group_admin(uuid) set search_path = '';
alter function public.is_chat_group_member(uuid) set search_path = '';
alter function public.is_chat_group_owner(uuid) set search_path = '';
alter function public.is_story_owner(uuid) set search_path = '';
alter function public.join_channel(uuid) set search_path = '';
alter function public.join_chat_group(uuid) set search_path = '';
alter function public.leave_channel(uuid) set search_path = '';
alter function public.leave_chat_group(uuid) set search_path = '';
alter function public.mark_messages_read(uuid) set search_path = '';
alter function public.register_lumo_push_token(text, text, text) set search_path = '';
alter function public.set_channel_post_pinned(uuid, boolean) set search_path = '';
alter function public.set_direct_message_pinned(uuid, boolean) set search_path = '';
alter function public.set_group_message_pinned(uuid, boolean) set search_path = '';
