-- Interactive Stories: private, one-vote-per-viewer story polls.
-- Additive migration. Existing stories and story interactions remain unchanged.

create table if not exists public.story_polls (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null unique references public.stories(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  question text not null
    check (char_length(btrim(question)) between 1 and 120),
  created_at timestamptz not null default now()
);

create table if not exists public.story_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.story_polls(id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 60),
  position smallint not null check (position between 0 and 3),
  unique (poll_id, position)
);

create unique index if not exists story_poll_options_unique_label_idx
  on public.story_poll_options (poll_id, lower(btrim(label)));

create table if not exists public.story_poll_votes (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.story_polls(id) on delete cascade,
  option_id uuid not null references public.story_poll_options(id) on delete cascade,
  voter_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (poll_id, voter_id)
);

create index if not exists story_poll_votes_option_idx
  on public.story_poll_votes (option_id);

alter table public.story_polls enable row level security;
alter table public.story_poll_options enable row level security;
alter table public.story_poll_votes enable row level security;

revoke all on public.story_polls from anon, authenticated;
revoke all on public.story_poll_options from anon, authenticated;
revoke all on public.story_poll_votes from anon, authenticated;
grant select on public.story_polls to authenticated;
grant select on public.story_poll_options to authenticated;
grant select on public.story_poll_votes to authenticated;

drop policy if exists story_polls_read_visible on public.story_polls;
create policy story_polls_read_visible
  on public.story_polls for select to authenticated
  using (public.can_view_story(story_id));

drop policy if exists story_poll_options_read_visible on public.story_poll_options;
create policy story_poll_options_read_visible
  on public.story_poll_options for select to authenticated
  using (
    exists (
      select 1
      from public.story_polls p
      where p.id = story_poll_options.poll_id
        and public.can_view_story(p.story_id)
    )
  );

drop policy if exists story_poll_votes_read_private on public.story_poll_votes;
create policy story_poll_votes_read_private
  on public.story_poll_votes for select to authenticated
  using (voter_id = (select auth.uid()));

create or replace function public.create_story_poll(
  p_story_id uuid,
  p_question text,
  p_options text[]
)
returns uuid
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_owner uuid := (select auth.uid());
  v_question text := btrim(coalesce(p_question, ''));
  v_poll_id uuid;
  v_option text;
  v_position integer := 0;
begin
  if v_owner is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not public.is_story_owner(p_story_id) then
    raise exception 'Only the story owner can add a poll' using errcode = '42501';
  end if;

  if char_length(v_question) not between 1 and 120 then
    raise exception 'Poll question must be between 1 and 120 characters' using errcode = '22023';
  end if;

  if p_options is null or cardinality(p_options) not between 2 and 4 then
    raise exception 'A poll needs between 2 and 4 options' using errcode = '22023';
  end if;

  if exists (
    select 1
    from unnest(p_options) as item(value)
    where char_length(btrim(coalesce(item.value, ''))) not between 1 and 60
  ) then
    raise exception 'Each poll option must be between 1 and 60 characters' using errcode = '22023';
  end if;

  if (
    select count(distinct lower(btrim(item.value)))
    from unnest(p_options) as item(value)
  ) <> cardinality(p_options) then
    raise exception 'Poll options must be unique' using errcode = '22023';
  end if;

  insert into public.story_polls (story_id, owner_id, question)
  values (p_story_id, v_owner, v_question)
  returning id into v_poll_id;

  foreach v_option in array p_options loop
    insert into public.story_poll_options (poll_id, label, position)
    values (v_poll_id, btrim(v_option), v_position);
    v_position := v_position + 1;
  end loop;

  return v_poll_id;
end;
$function$;

create or replace function public.cast_story_poll_vote(
  p_poll_id uuid,
  p_option_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_user uuid := (select auth.uid());
  v_story_id uuid;
begin
  if v_user is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select p.story_id into v_story_id
  from public.story_polls p
  where p.id = p_poll_id;

  if v_story_id is null or not public.can_view_story(v_story_id) then
    raise exception 'This story poll is not available' using errcode = '42501';
  end if;

  if public.is_story_owner(v_story_id) then
    raise exception 'Story owners cannot vote in their own poll' using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.story_poll_options o
    where o.id = p_option_id and o.poll_id = p_poll_id
  ) then
    raise exception 'Invalid poll option' using errcode = '22023';
  end if;

  insert into public.story_poll_votes (poll_id, option_id, voter_id)
  values (p_poll_id, p_option_id, v_user)
  on conflict (poll_id, voter_id) do nothing;

  return exists (
    select 1
    from public.story_poll_votes v
    where v.poll_id = p_poll_id
      and v.voter_id = v_user
      and v.option_id = p_option_id
  );
end;
$function$;

create or replace function public.get_story_poll_results(p_story_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set row_security = off
as $function$
declare
  v_result jsonb;
begin
  if (select auth.uid()) is null or not public.can_view_story(p_story_id) then
    raise exception 'This story poll is not available' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'id', p.id,
    'question', p.question,
    'options', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'label', o.label,
          'votes', (
            select count(*)::integer
            from public.story_poll_votes v
            where v.option_id = o.id
          )
        ) order by o.position
      )
      from public.story_poll_options o
      where o.poll_id = p.id
    ), '[]'::jsonb),
    'my_vote_id', (
      select v.option_id
      from public.story_poll_votes v
      where v.poll_id = p.id
        and v.voter_id = (select auth.uid())
      limit 1
    )
  )
  into v_result
  from public.story_polls p
  where p.story_id = p_story_id;

  return v_result;
end;
$function$;

revoke all on function public.create_story_poll(uuid, text, text[]) from public, anon;
revoke all on function public.cast_story_poll_vote(uuid, uuid) from public, anon;
revoke all on function public.get_story_poll_results(uuid) from public, anon;
grant execute on function public.create_story_poll(uuid, text, text[]) to authenticated;
grant execute on function public.cast_story_poll_vote(uuid, uuid) to authenticated;
grant execute on function public.get_story_poll_results(uuid) to authenticated;
