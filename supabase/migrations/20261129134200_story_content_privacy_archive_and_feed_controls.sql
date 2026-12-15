create table if not exists public.story_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  audience text not null default 'everyone' check (audience in ('everyone','followers','close_friends')),
  replies text not null default 'everyone' check (replies in ('everyone','followers','nobody')),
  reactions text not null default 'everyone' check (reactions in ('everyone','followers','nobody')),
  archive_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table if not exists public.story_close_friends (
  owner_id uuid not null references auth.users(id) on delete cascade,
  friend_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  check (owner_id <> friend_id)
);

create table if not exists public.story_hidden_viewers (
  owner_id uuid not null references auth.users(id) on delete cascade,
  hidden_user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, hidden_user_id),
  check (owner_id <> hidden_user_id)
);

create table if not exists public.content_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  recommendations_enabled boolean not null default true,
  sensitive_content_mode text not null default 'blur'
    check (sensitive_content_mode in ('show','blur','hide')),
  updated_at timestamptz not null default now()
);

alter table public.posts
  add column if not exists is_sensitive boolean not null default false;

create table if not exists public.story_replies (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references public.stories(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists story_replies_story_created_idx
  on public.story_replies(story_id, created_at desc);

create table if not exists public.story_reactions (
  story_id uuid not null references public.stories(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  reaction text not null check (reaction in ('❤️','😂','🔥','👏','😮','🥰')),
  created_at timestamptz not null default now(),
  primary key (story_id, user_id)
);

alter table public.story_preferences enable row level security;
alter table public.story_close_friends enable row level security;
alter table public.story_hidden_viewers enable row level security;
alter table public.content_preferences enable row level security;
alter table public.story_replies enable row level security;
alter table public.story_reactions enable row level security;

drop policy if exists story_preferences_owner_all on public.story_preferences;
create policy story_preferences_owner_all on public.story_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists story_close_friends_owner_all on public.story_close_friends;
create policy story_close_friends_owner_all on public.story_close_friends
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists story_hidden_viewers_owner_all on public.story_hidden_viewers;
create policy story_hidden_viewers_owner_all on public.story_hidden_viewers
  for all to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists content_preferences_owner_all on public.content_preferences;
create policy content_preferences_owner_all on public.content_preferences
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

create or replace function public.can_view_story(p_story_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
set row_security = off
as $$
declare
  v_owner uuid;
  v_created_at timestamptz;
  v_viewer uuid := auth.uid();
  v_audience text;
  v_archive_enabled boolean;
begin
  if v_viewer is null then
    return false;
  end if;

  select s.user_id, s.created_at
    into v_owner, v_created_at
  from public.stories s
  where s.id = p_story_id;

  if not found then
    return false;
  end if;

  if v_owner = v_viewer then
    if v_created_at >= now() - interval '24 hours' then
      return true;
    end if;
    select coalesce(sp.archive_enabled, true)
      into v_archive_enabled
    from public.story_preferences sp
    where sp.user_id = v_owner;
    return coalesce(v_archive_enabled, true);
  end if;

  if v_created_at < now() - interval '24 hours' then
    return false;
  end if;

  if exists (
    select 1 from public.story_hidden_viewers hv
    where hv.owner_id = v_owner and hv.hidden_user_id = v_viewer
  ) then
    return false;
  end if;

  select coalesce(sp.audience, 'everyone')
    into v_audience
  from public.story_preferences sp
  where sp.user_id = v_owner;

  v_audience := coalesce(v_audience, 'everyone');

  if v_audience = 'everyone' then
    return true;
  elsif v_audience = 'followers' then
    return exists (
      select 1 from public.follows f
      where f.follower_id = v_viewer and f.following_id = v_owner
    );
  elsif v_audience = 'close_friends' then
    return exists (
      select 1 from public.story_close_friends cf
      where cf.owner_id = v_owner and cf.friend_id = v_viewer
    );
  end if;

  return false;
end;
$$;

create or replace function public.is_story_owner(p_story_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth
set row_security = off
as $$
  select exists (
    select 1 from public.stories s
    where s.id = p_story_id and s.user_id = auth.uid()
  );
$$;

create or replace function public.can_interact_with_story(p_story_id uuid, p_kind text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, auth
set row_security = off
as $$
declare
  v_owner uuid;
  v_setting text;
begin
  if auth.uid() is null or not public.can_view_story(p_story_id) then
    return false;
  end if;

  select s.user_id into v_owner
  from public.stories s where s.id = p_story_id;

  if v_owner is null or v_owner = auth.uid() then
    return false;
  end if;

  if p_kind = 'reply' then
    select coalesce(sp.replies, 'everyone') into v_setting
    from public.story_preferences sp where sp.user_id = v_owner;
  elsif p_kind = 'reaction' then
    select coalesce(sp.reactions, 'everyone') into v_setting
    from public.story_preferences sp where sp.user_id = v_owner;
  else
    return false;
  end if;

  v_setting := coalesce(v_setting, 'everyone');

  if v_setting = 'nobody' then
    return false;
  elsif v_setting = 'everyone' then
    return true;
  elsif v_setting = 'followers' then
    return exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid() and f.following_id = v_owner
    );
  end if;

  return false;
end;
$$;

create or replace function public.get_story_interaction_permissions(p_story_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, auth
set row_security = off
as $$
  select jsonb_build_object(
    'can_reply', public.can_interact_with_story(p_story_id, 'reply'),
    'can_react', public.can_interact_with_story(p_story_id, 'reaction')
  );
$$;

drop policy if exists "stories visible for 24h" on public.stories;
drop policy if exists stories_visible_with_owner_preferences on public.stories;
create policy stories_visible_with_owner_preferences on public.stories
  for select to authenticated using (public.can_view_story(id));

drop policy if exists story_replies_read_participants on public.story_replies;
create policy story_replies_read_participants on public.story_replies
  for select to authenticated using (
    sender_id = auth.uid() or public.is_story_owner(story_id)
  );

drop policy if exists story_replies_insert_with_permission on public.story_replies;
create policy story_replies_insert_with_permission on public.story_replies
  for insert to authenticated with check (
    sender_id = auth.uid()
    and public.can_interact_with_story(story_id, 'reply')
  );

drop policy if exists story_replies_delete_participants on public.story_replies;
create policy story_replies_delete_participants on public.story_replies
  for delete to authenticated using (
    sender_id = auth.uid() or public.is_story_owner(story_id)
  );

drop policy if exists story_reactions_read_visible on public.story_reactions;
create policy story_reactions_read_visible on public.story_reactions
  for select to authenticated using (
    public.can_view_story(story_id)
    and (user_id = auth.uid() or public.is_story_owner(story_id))
  );

drop policy if exists story_reactions_insert_with_permission on public.story_reactions;
create policy story_reactions_insert_with_permission on public.story_reactions
  for insert to authenticated with check (
    user_id = auth.uid()
    and public.can_interact_with_story(story_id, 'reaction')
  );

drop policy if exists story_reactions_update_with_permission on public.story_reactions;
create policy story_reactions_update_with_permission on public.story_reactions
  for update to authenticated using (
    user_id = auth.uid() and public.can_interact_with_story(story_id, 'reaction')
  ) with check (
    user_id = auth.uid() and public.can_interact_with_story(story_id, 'reaction')
  );

drop policy if exists story_reactions_delete_self on public.story_reactions;
create policy story_reactions_delete_self on public.story_reactions
  for delete to authenticated using (user_id = auth.uid());

grant select, insert, update, delete on public.story_preferences to authenticated;
grant select, insert, delete on public.story_close_friends to authenticated;
grant select, insert, delete on public.story_hidden_viewers to authenticated;
grant select, insert, update, delete on public.content_preferences to authenticated;
grant select, insert, delete on public.story_replies to authenticated;
grant select, insert, update, delete on public.story_reactions to authenticated;

grant execute on function public.can_view_story(uuid) to authenticated;
grant execute on function public.is_story_owner(uuid) to authenticated;
grant execute on function public.can_interact_with_story(uuid, text) to authenticated;
grant execute on function public.get_story_interaction_permissions(uuid) to authenticated;
