drop policy if exists "comment reactions are readable" on public.comment_reactions;
create policy "comment reactions follow visible posts"
on public.comment_reactions for select to authenticated
using (
  exists (
    select 1
    from public.comments c
    join public.posts p on p.id = c.post_id
    where c.id = comment_reactions.comment_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);
