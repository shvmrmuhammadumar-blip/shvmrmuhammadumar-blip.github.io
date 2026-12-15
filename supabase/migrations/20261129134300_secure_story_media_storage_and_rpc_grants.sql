insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'story-media',
  'story-media',
  false,
  52428800,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/avif','video/mp4','video/quicktime','video/x-m4v','video/webm']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists story_media_upload_own_folder on storage.objects;
create policy story_media_upload_own_folder
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'story-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists story_media_read_with_story_permission on storage.objects;
create policy story_media_read_with_story_permission
  on storage.objects for select to authenticated
  using (
    bucket_id = 'story-media'
    and exists (
      select 1 from public.stories s
      where s.media_path = name
        and public.can_view_story(s.id)
    )
  );

drop policy if exists story_media_delete_own_folder on storage.objects;
create policy story_media_delete_own_folder
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'story-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

revoke all on function public.can_view_story(uuid) from public, anon;
revoke all on function public.is_story_owner(uuid) from public, anon;
revoke all on function public.can_interact_with_story(uuid, text) from public, anon;
revoke all on function public.get_story_interaction_permissions(uuid) from public, anon;

grant execute on function public.can_view_story(uuid) to authenticated;
grant execute on function public.is_story_owner(uuid) to authenticated;
grant execute on function public.can_interact_with_story(uuid, text) to authenticated;
grant execute on function public.get_story_interaction_permissions(uuid) to authenticated;
