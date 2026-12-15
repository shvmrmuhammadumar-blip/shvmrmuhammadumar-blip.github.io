begin;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.messaging_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  who_can_message_me text not null default 'everyone'
    check (who_can_message_me in ('everyone', 'followers', 'following', 'mutuals', 'nobody')),
  typing_indicators_enabled boolean not null default true,
  read_receipts_enabled boolean not null default true,
  media_download_policy text not null default 'always'
    check (media_download_policy in ('always', 'wifi_only', 'manual')),
  link_previews_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.messaging_preferences enable row level security;
grant select, insert, update on public.messaging_preferences to authenticated;
drop policy if exists "Users read own messaging preferences" on public.messaging_preferences;
create policy "Users read own messaging preferences"
  on public.messaging_preferences for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users insert own messaging preferences" on public.messaging_preferences;
create policy "Users insert own messaging preferences"
  on public.messaging_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "Users update own messaging preferences" on public.messaging_preferences;
create policy "Users update own messaging preferences"
  on public.messaging_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create table if not exists public.message_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  first_message_id uuid references public.messages(id) on delete set null,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint message_requests_distinct_users check (sender_id <> receiver_id),
  constraint message_requests_sender_receiver_unique unique (sender_id, receiver_id)
);

create index if not exists message_requests_receiver_pending_idx
  on public.message_requests (receiver_id, created_at desc)
  where status = 'pending';
create index if not exists message_requests_sender_status_idx
  on public.message_requests (sender_id, status);

alter table public.message_requests enable row level security;
grant select, update(status) on public.message_requests to authenticated;
drop policy if exists "Participants read message requests" on public.message_requests;
create policy "Participants read message requests"
  on public.message_requests for select to authenticated
  using (sender_id = (select auth.uid()) or receiver_id = (select auth.uid()));
drop policy if exists "Recipients respond to message requests" on public.message_requests;
create policy "Recipients respond to message requests"
  on public.message_requests for update to authenticated
  using (receiver_id = (select auth.uid()) and status = 'pending')
  with check (receiver_id = (select auth.uid()) and status in ('accepted', 'declined'));

create table if not exists public.conversation_preferences (
  user_id uuid not null references auth.users(id) on delete cascade,
  other_user_id uuid not null references auth.users(id) on delete cascade,
  is_muted boolean not null default false,
  muted_until timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, other_user_id),
  constraint conversation_preferences_distinct_users check (user_id <> other_user_id)
);

alter table public.conversation_preferences enable row level security;
grant select, insert, update, delete on public.conversation_preferences to authenticated;
drop policy if exists "Users read own conversation preferences" on public.conversation_preferences;
create policy "Users read own conversation preferences"
  on public.conversation_preferences for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "Users insert own conversation preferences" on public.conversation_preferences;
create policy "Users insert own conversation preferences"
  on public.conversation_preferences for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "Users update own conversation preferences" on public.conversation_preferences;
create policy "Users update own conversation preferences"
  on public.conversation_preferences for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
drop policy if exists "Users delete own conversation preferences" on public.conversation_preferences;
create policy "Users delete own conversation preferences"
  on public.conversation_preferences for delete to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.enforce_direct_message_request()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_status text;
  v_policy text;
  v_allowed boolean := false;
  v_has_history boolean := false;
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.sender_id <> auth.uid() then
    raise exception 'You can only send messages as yourself';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended(new.sender_id::text || ':' || new.receiver_id::text, 0)
  );

  select mr.status
    into v_status
    from public.message_requests mr
    where mr.sender_id = new.sender_id
      and mr.receiver_id = new.receiver_id
    for update;

  if found then
    if v_status = 'accepted' then
      return new;
    elsif v_status = 'pending' then
      raise exception 'Your message request is waiting for a response';
    else
      raise exception 'This user declined your message request';
    end if;
  end if;

  select exists (
    select 1
    from public.messages m
    where (m.sender_id = new.sender_id and m.receiver_id = new.receiver_id)
       or (m.sender_id = new.receiver_id and m.receiver_id = new.sender_id)
  ) into v_has_history;

  if v_has_history then
    return new;
  end if;

  select mp.who_can_message_me
    into v_policy
    from public.messaging_preferences mp
    where mp.user_id = new.receiver_id;

  v_policy := coalesce(v_policy, 'everyone');

  v_allowed := case v_policy
    when 'everyone' then true
    when 'followers' then exists (
      select 1 from public.follows f
      where f.follower_id = new.sender_id
        and f.following_id = new.receiver_id
    )
    when 'following' then exists (
      select 1 from public.follows f
      where f.follower_id = new.receiver_id
        and f.following_id = new.sender_id
    )
    when 'mutuals' then (
      exists (
        select 1 from public.follows f
        where f.follower_id = new.sender_id
          and f.following_id = new.receiver_id
      )
      and exists (
        select 1 from public.follows f
        where f.follower_id = new.receiver_id
          and f.following_id = new.sender_id
      )
    )
    else false
  end;

  insert into public.message_requests (
    sender_id, receiver_id, first_message_id, status
  )
  values (
    new.sender_id, new.receiver_id, new.id,
    case when v_allowed then 'accepted' else 'pending' end
  );

  return new;
end;
$$;

revoke all on function private.enforce_direct_message_request() from public, anon, authenticated;

drop trigger if exists enforce_direct_message_request on public.messages;
create trigger enforce_direct_message_request
  before insert on public.messages
  for each row execute function private.enforce_direct_message_request();

create or replace function public.mark_messages_read(p_other_user_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  marked_count integer;
begin
  if auth.uid() is null or p_other_user_id = auth.uid() then
    raise exception 'Invalid conversation';
  end if;

  if exists (
    select 1
    from public.messaging_preferences mp
    where mp.user_id = auth.uid()
      and mp.read_receipts_enabled = false
  ) then
    return 0;
  end if;

  update public.messages
    set read_at = now()
    where sender_id = p_other_user_id
      and receiver_id = auth.uid()
      and read_at is null;

  get diagnostics marked_count = row_count;
  return marked_count;
end;
$$;

revoke all on function public.mark_messages_read(uuid) from public, anon;
grant execute on function public.mark_messages_read(uuid) to authenticated;

drop policy if exists "LUMO DM typing channel read" on realtime.messages;
create policy "LUMO DM typing channel read"
  on realtime.messages for select to authenticated
  using (
    extension = 'broadcast'
    and split_part((select realtime.topic()), ':', 1) = 'dm'
    and (
      split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
      or split_part((select realtime.topic()), ':', 3) = (select auth.uid())::text
    )
    and exists (
      select 1 from public.messages m
      where (
        m.sender_id = (select auth.uid())
        and m.receiver_id::text = case
          when split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
            then split_part((select realtime.topic()), ':', 3)
          else split_part((select realtime.topic()), ':', 2)
        end
      ) or (
        m.receiver_id = (select auth.uid())
        and m.sender_id::text = case
          when split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
            then split_part((select realtime.topic()), ':', 3)
          else split_part((select realtime.topic()), ':', 2)
        end
      )
    )
  );

drop policy if exists "LUMO DM typing channel write" on realtime.messages;
create policy "LUMO DM typing channel write"
  on realtime.messages for insert to authenticated
  with check (
    extension = 'broadcast'
    and split_part((select realtime.topic()), ':', 1) = 'dm'
    and (
      split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
      or split_part((select realtime.topic()), ':', 3) = (select auth.uid())::text
    )
    and exists (
      select 1 from public.messages m
      where (
        m.sender_id = (select auth.uid())
        and m.receiver_id::text = case
          when split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
            then split_part((select realtime.topic()), ':', 3)
          else split_part((select realtime.topic()), ':', 2)
        end
      ) or (
        m.receiver_id = (select auth.uid())
        and m.sender_id::text = case
          when split_part((select realtime.topic()), ':', 2) = (select auth.uid())::text
            then split_part((select realtime.topic()), ':', 3)
          else split_part((select realtime.topic()), ':', 2)
        end
      )
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'messaging_preferences'
    ) then
      alter publication supabase_realtime add table public.messaging_preferences;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'message_requests'
    ) then
      alter publication supabase_realtime add table public.message_requests;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'conversation_preferences'
    ) then
      alter publication supabase_realtime add table public.conversation_preferences;
    end if;
  end if;
end
$$;

commit;
