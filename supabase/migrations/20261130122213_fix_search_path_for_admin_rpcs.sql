-- These RPCs were inspected: every application table and helper function is
-- schema-qualified. An empty search_path removes object-shadowing risk while
-- preserving their existing bodies, signatures, ACLs and runtime behavior.

alter function public.add_channel_subscribers(uuid, uuid[]) set search_path = '';
alter function public.add_chat_group_members(uuid, uuid[]) set search_path = '';
alter function public.create_chat_group(text, text, text, boolean, uuid[]) set search_path = '';
alter function public.is_channel_admin(uuid) set search_path = '';
alter function public.is_platform_developer() set search_path = '';
alter function public.remove_chat_group_member(uuid, uuid) set search_path = '';
alter function public.set_channel_member_role(uuid, uuid, text) set search_path = '';
alter function public.set_chat_group_member_role(uuid, uuid, text) set search_path = '';
alter function public.set_live_user_ban(uuid, text, text) set search_path = '';
alter function public.transfer_channel_ownership(uuid, uuid) set search_path = '';
alter function public.transfer_chat_group_ownership(uuid, uuid) set search_path = '';
alter function public.update_chat_group_details(uuid, text, text, text, boolean) set search_path = '';
