drop policy if exists story_media_read_with_story_permission on storage.objects;
create policy story_media_read_with_story_permission
  on storage.objects for select to authenticated
  using (
    bucket_id = 'story-media'
    and exists (
      select 1
      from public.stories s
      where s.media_path = name
        and s.user_id::text = (storage.foldername(name))[1]
        and public.can_view_story(s.id)
    )
  );
