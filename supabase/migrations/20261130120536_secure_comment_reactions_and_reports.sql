-- Keep comment reactions and reports aligned with the visibility of their parent post.

drop policy if exists "users can add own comment reactions" on public.comment_reactions;
create policy "users can add own comment reactions on visible posts"
on public.comment_reactions
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = comment_reactions.comment_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "users can update own comment reactions" on public.comment_reactions;
create policy "users can update own comment reactions on visible posts"
on public.comment_reactions
for update
to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = comment_reactions.comment_id
      and private.can_view_post(p.user_id, p.visibility)
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = comment_reactions.comment_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "users can submit comment reports" on public.comment_reports;
create policy "users can report comments on visible posts"
on public.comment_reports
for insert
to authenticated
with check (
  reporter_id = (select auth.uid())
  and reporter_id <> reported_user_id
  and exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = comment_reports.comment_id
      and c.post_id = comment_reports.post_id
      and c.user_id = comment_reports.reported_user_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);
