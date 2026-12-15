-- LUMO Content Series. Episode rows reference existing posts; no media is duplicated.
create table if not exists public.content_series (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 70),
  description text check (description is null or char_length(description) <= 240),
  visibility text not null default 'public'
    check (visibility in ('public', 'followers', 'close_circle', 'private')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, title)
);
create index if not exists content_series_owner_updated_idx
  on public.content_series (owner_id, updated_at desc);

create table if not exists public.content_series_items (
  id uuid primary key default gen_random_uuid(),
  series_id uuid not null references public.content_series(id) on delete cascade,
  post_id uuid not null references public.posts(id) on delete cascade,
  position integer not null default 0 check (position >= 0),
  created_at timestamptz not null default now(),
  constraint content_series_items_series_post_key unique (series_id, post_id),
  constraint content_series_items_series_position_key
    unique (series_id, position) deferrable initially immediate
);
create index if not exists content_series_items_post_idx
  on public.content_series_items (post_id);

alter table public.content_series enable row level security;
alter table public.content_series_items enable row level security;
revoke all on public.content_series from public, anon;
revoke all on public.content_series_items from public, anon;
grant select, insert, update, delete on public.content_series to authenticated;
grant select, insert, update, delete on public.content_series_items to authenticated;

drop policy if exists content_series_read_visible on public.content_series;
create policy content_series_read_visible
  on public.content_series for select to authenticated
  using (private.can_view_post(owner_id, visibility));
drop policy if exists content_series_insert_own on public.content_series;
create policy content_series_insert_own
  on public.content_series for insert to authenticated
  with check (owner_id = (select auth.uid()));
drop policy if exists content_series_update_own on public.content_series;
create policy content_series_update_own
  on public.content_series for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));
drop policy if exists content_series_delete_own on public.content_series;
create policy content_series_delete_own
  on public.content_series for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists content_series_items_read_visible on public.content_series_items;
create policy content_series_items_read_visible
  on public.content_series_items for select to authenticated
  using (
    exists (
      select 1 from public.content_series s
      join public.posts p on p.id = content_series_items.post_id
      where s.id = content_series_items.series_id
        and private.can_view_post(s.owner_id, s.visibility)
        and private.can_view_post(p.user_id, p.visibility)
    )
  );
drop policy if exists content_series_items_insert_own_posts on public.content_series_items;
create policy content_series_items_insert_own_posts
  on public.content_series_items for insert to authenticated
  with check (
    exists (
      select 1 from public.content_series s
      join public.posts p on p.id = content_series_items.post_id
      where s.id = content_series_items.series_id
        and s.owner_id = (select auth.uid())
        and p.user_id = (select auth.uid())
    )
  );
drop policy if exists content_series_items_update_own_posts on public.content_series_items;
create policy content_series_items_update_own_posts
  on public.content_series_items for update to authenticated
  using (
    exists (
      select 1 from public.content_series s
      join public.posts p on p.id = content_series_items.post_id
      where s.id = content_series_items.series_id
        and s.owner_id = (select auth.uid())
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.content_series s
      join public.posts p on p.id = content_series_items.post_id
      where s.id = content_series_items.series_id
        and s.owner_id = (select auth.uid())
        and p.user_id = (select auth.uid())
    )
  );
drop policy if exists content_series_items_delete_own on public.content_series_items;
create policy content_series_items_delete_own
  on public.content_series_items for delete to authenticated
  using (
    exists (
      select 1 from public.content_series s
      where s.id = content_series_items.series_id
        and s.owner_id = (select auth.uid())
    )
  );

create or replace function public.move_content_series_item(p_item_id uuid, p_direction text)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_owner_id uuid;
  v_series_id uuid;
  v_position integer;
  v_other_id uuid;
  v_other_position integer;
begin
  if v_user_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_direction not in ('up', 'down') then
    raise exception 'Direction must be up or down' using errcode = '22023';
  end if;

  select s.owner_id, i.series_id, i.position
    into v_owner_id, v_series_id, v_position
  from public.content_series_items i
  join public.content_series s on s.id = i.series_id
  where i.id = p_item_id
  for update of i;

  if not found or v_owner_id <> v_user_id then
    raise exception 'Series item not found or not owned by user' using errcode = '42501';
  end if;

  if p_direction = 'up' then
    select i.id, i.position into v_other_id, v_other_position
    from public.content_series_items i
    where i.series_id = v_series_id and i.position < v_position
    order by i.position desc limit 1 for update;
  else
    select i.id, i.position into v_other_id, v_other_position
    from public.content_series_items i
    where i.series_id = v_series_id and i.position > v_position
    order by i.position asc limit 1 for update;
  end if;

  if v_other_id is null then return false; end if;
  set constraints content_series_items_series_position_key deferred;
  update public.content_series_items set position = v_other_position where id = p_item_id;
  update public.content_series_items set position = v_position where id = v_other_id;
  update public.content_series set updated_at = now() where id = v_series_id;
  return true;
end;
$function$;

revoke all on function public.move_content_series_item(uuid, text) from public, anon;
grant execute on function public.move_content_series_item(uuid, text) to authenticated;
