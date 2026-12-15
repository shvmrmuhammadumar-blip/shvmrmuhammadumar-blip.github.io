-- LUMO social privacy and lightweight curation
-- Additive only: existing posts remain public, existing saved_post rows are untouched.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;

alter table public.posts
  add column if not exists visibility text not null default 'public';

alter table public.posts
  drop constraint if exists posts_visibility_check;
alter table public.posts
  add constraint posts_visibility_check
  check (visibility in ('public', 'followers', 'close_circle', 'private'));

create index if not exists posts_visibility_created_at_idx
  on public.posts (visibility, created_at desc);

create or replace function private.can_view_post(p_owner_id uuid, p_visibility text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when (select auth.uid()) is null then false
    when p_owner_id = (select auth.uid()) then true
    when p_visibility = 'public' then true
    when p_visibility = 'followers' then exists (
      select 1
      from public.follows f
      where f.follower_id = (select auth.uid())
        and f.following_id = p_owner_id
    )
    when p_visibility = 'close_circle' then exists (
      select 1
      from public.story_close_friends cf
      where cf.owner_id = p_owner_id
        and cf.friend_id = (select auth.uid())
    )
    else false
  end;
$function$;

revoke all on function private.can_view_post(uuid, text) from public, anon;
grant execute on function private.can_view_post(uuid, text) to authenticated;

drop policy if exists "posts are readable" on public.posts;
create policy "posts are readable by audience"
on public.posts for select to authenticated
using (private.can_view_post(user_id, visibility));

drop policy if exists "comments are readable" on public.comments;
create policy "comments follow post visibility"
on public.comments for select to authenticated
using (
  exists (
    select 1 from public.posts p
    where p.id = comments.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "comment as yourself" on public.comments;
create policy "comment on visible posts"
on public.comments for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.posts p
    where p.id = comments.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "users can update own comments" on public.comments;
create policy "update own comments on visible posts"
on public.comments for update to authenticated
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.posts p
    where p.id = comments.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.posts p
    where p.id = comments.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "likes are readable" on public.likes;
create policy "likes follow post visibility"
on public.likes for select to authenticated
using (
  exists (
    select 1 from public.posts p
    where p.id = likes.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "like as yourself" on public.likes;
create policy "like visible posts as yourself"
on public.likes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.posts p
    where p.id = likes.post_id
      and private.can_view_post(p.user_id, p.visibility)
  )
);

-- Saved collections contain references only; no media is copied or uploaded.
create table if not exists public.saved_collections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 48),
  description text check (description is null or char_length(description) <= 160),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
alter table public.saved_collections enable row level security;
grant select, insert, update, delete on public.saved_collections to authenticated;
revoke all on public.saved_collections from anon;

drop policy if exists "Users manage own saved collections" on public.saved_collections;
create policy "Users manage own saved collections"
on public.saved_collections for all to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

create table if not exists public.saved_collection_items (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null references public.saved_collections(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (collection_id, post_id)
);
create index if not exists saved_collection_items_order_idx
  on public.saved_collection_items (collection_id, position, created_at);
alter table public.saved_collection_items enable row level security;
grant select, insert, update, delete on public.saved_collection_items to authenticated;
revoke all on public.saved_collection_items from anon;

drop policy if exists "Users view visible saved collection items" on public.saved_collection_items;
create policy "Users view visible saved collection items"
on public.saved_collection_items for select to authenticated
using (
  exists (
    select 1
    from public.saved_collections c
    join public.posts p on p.id = saved_collection_items.post_id
    where c.id = saved_collection_items.collection_id
      and c.user_id = (select auth.uid())
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "Users add saved posts to own collections" on public.saved_collection_items;
create policy "Users add saved posts to own collections"
on public.saved_collection_items for insert to authenticated
with check (
  exists (
    select 1
    from public.saved_collections c
    join public.posts p on p.id = saved_collection_items.post_id
    join public.saved_post s on s.post_id = p.id
      and s.user_id = (select auth.uid())
    where c.id = saved_collection_items.collection_id
      and c.user_id = (select auth.uid())
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "Users update own collection item order" on public.saved_collection_items;
create policy "Users update own collection item order"
on public.saved_collection_items for update to authenticated
using (
  exists (
    select 1 from public.saved_collections c
    where c.id = saved_collection_items.collection_id
      and c.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.saved_collections c
    join public.posts p on p.id = saved_collection_items.post_id
    where c.id = saved_collection_items.collection_id
      and c.user_id = (select auth.uid())
      and private.can_view_post(p.user_id, p.visibility)
  )
);

drop policy if exists "Users remove own collection items" on public.saved_collection_items;
create policy "Users remove own collection items"
on public.saved_collection_items for delete to authenticated
using (
  exists (
    select 1 from public.saved_collections c
    where c.id = saved_collection_items.collection_id
      and c.user_id = (select auth.uid())
  )
);

-- Ephemeral text notes: 80 characters maximum, 24-hour maximum lifetime.
create table if not exists public.user_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 80),
  audience text not null default 'followers'
    check (audience in ('followers', 'close_circle', 'private')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '24 hours'),
  constraint user_notes_expiry_check
    check (expires_at > created_at and expires_at <= created_at + interval '24 hours')
);
create index if not exists user_notes_active_idx
  on public.user_notes (user_id, expires_at desc);
alter table public.user_notes enable row level security;
grant select, insert, update, delete on public.user_notes to authenticated;
revoke all on public.user_notes from anon;

create or replace function private.can_view_note(p_owner_id uuid, p_audience text, p_expires_at timestamptz)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when (select auth.uid()) is null or p_expires_at <= now() then false
    when p_owner_id = (select auth.uid()) then true
    when p_audience = 'followers' then exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid())
        and f.following_id = p_owner_id
    )
    when p_audience = 'close_circle' then exists (
      select 1 from public.story_close_friends cf
      where cf.owner_id = p_owner_id
        and cf.friend_id = (select auth.uid())
    )
    else false
  end;
$function$;
revoke all on function private.can_view_note(uuid, text, timestamptz) from public, anon;
grant execute on function private.can_view_note(uuid, text, timestamptz) to authenticated;

create policy "Users view active audience notes"
on public.user_notes for select to authenticated
using (private.can_view_note(user_id, audience, expires_at));
create policy "Users create own active notes"
on public.user_notes for insert to authenticated
with check (
  user_id = (select auth.uid())
  and expires_at > now()
  and expires_at <= now() + interval '24 hours'
);
create policy "Users update own notes"
on public.user_notes for update to authenticated
using (user_id = (select auth.uid()))
with check (
  user_id = (select auth.uid())
  and expires_at > now()
  and expires_at <= now() + interval '24 hours'
);
create policy "Users delete own notes"
on public.user_notes for delete to authenticated
using (user_id = (select auth.uid()));

-- Moments are curated lists of existing post IDs, not duplicated media.
create table if not exists public.moments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 60),
  description text check (description is null or char_length(description) <= 240),
  audience text not null default 'private'
    check (audience in ('public', 'followers', 'close_circle', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists moments_owner_created_idx
  on public.moments (user_id, created_at desc);
alter table public.moments enable row level security;
grant select, insert, update, delete on public.moments to authenticated;
revoke all on public.moments from anon;

create or replace function private.can_view_moment(p_owner_id uuid, p_audience text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select case
    when (select auth.uid()) is null then false
    when p_owner_id = (select auth.uid()) then true
    when p_audience = 'public' then true
    when p_audience = 'followers' then exists (
      select 1 from public.follows f
      where f.follower_id = (select auth.uid())
        and f.following_id = p_owner_id
    )
    when p_audience = 'close_circle' then exists (
      select 1 from public.story_close_friends cf
      where cf.owner_id = p_owner_id
        and cf.friend_id = (select auth.uid())
    )
    else false
  end;
$function$;
revoke all on function private.can_view_moment(uuid, text) from public, anon;
grant execute on function private.can_view_moment(uuid, text) to authenticated;

create policy "Users view moments by audience"
on public.moments for select to authenticated
using (private.can_view_moment(user_id, audience));
create policy "Users create own moments"
on public.moments for insert to authenticated
with check (user_id = (select auth.uid()));
create policy "Users update own moments"
on public.moments for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));
create policy "Users delete own moments"
on public.moments for delete to authenticated
using (user_id = (select auth.uid()));

create table if not exists public.moment_items (
  id uuid primary key default gen_random_uuid(),
  moment_id uuid not null references public.moments(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (moment_id, post_id)
);
create index if not exists moment_items_order_idx
  on public.moment_items (moment_id, position, created_at);
alter table public.moment_items enable row level security;
grant select, insert, update, delete on public.moment_items to authenticated;
revoke all on public.moment_items from anon;

create policy "Users view moment items when content is visible"
on public.moment_items for select to authenticated
using (
  exists (
    select 1
    from public.moments m
    join public.posts p on p.id = moment_items.post_id
    where m.id = moment_items.moment_id
      and private.can_view_moment(m.user_id, m.audience)
      and private.can_view_post(p.user_id, p.visibility)
  )
);
create policy "Users add visible posts to own moments"
on public.moment_items for insert to authenticated
with check (
  exists (
    select 1
    from public.moments m
    join public.posts p on p.id = moment_items.post_id
    where m.id = moment_items.moment_id
      and m.user_id = (select auth.uid())
      and private.can_view_post(p.user_id, p.visibility)
  )
);
create policy "Users update own moment items"
on public.moment_items for update to authenticated
using (
  exists (
    select 1 from public.moments m
    where m.id = moment_items.moment_id
      and m.user_id = (select auth.uid())
  )
)
with check (
  exists (
    select 1
    from public.moments m
    join public.posts p on p.id = moment_items.post_id
    where m.id = moment_items.moment_id
      and m.user_id = (select auth.uid())
      and private.can_view_post(p.user_id, p.visibility)
  )
);
create policy "Users delete own moment items"
on public.moment_items for delete to authenticated
using (
  exists (
    select 1 from public.moments m
    where m.id = moment_items.moment_id
      and m.user_id = (select auth.uid())
  )
);

-- Per-conversation accent preset, independent from the app-wide theme.
alter table public.conversation_preferences
  add column if not exists theme_key text not null default 'classic';
alter table public.conversation_preferences
  drop constraint if exists conversation_preferences_theme_key_check;
alter table public.conversation_preferences
  add constraint conversation_preferences_theme_key_check
  check (theme_key in ('classic', 'ocean', 'rose', 'sand', 'forest'));
