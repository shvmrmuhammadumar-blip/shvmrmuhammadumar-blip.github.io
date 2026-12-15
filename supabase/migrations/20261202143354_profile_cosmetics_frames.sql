begin;

alter table public.coin_transactions
  drop constraint if exists coin_transactions_transaction_type_check;

alter table public.coin_transactions
  add constraint coin_transactions_transaction_type_check
  check (transaction_type in (
    'top_up',
    'gift_purchase',
    'gift_refund',
    'premium_bonus',
    'secret_code_reward',
    'admin_adjustment',
    'profile_frame_purchase'
  ));

create table if not exists public.profile_frame_catalog (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('water-flow', 'fire-flow')),
  title text not null check (char_length(title) between 2 and 60),
  description text not null default '' check (char_length(description) <= 240),
  coin_price bigint not null check (coin_price > 0),
  frame_type text not null check (frame_type in ('water_flow', 'fire_flow')),
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.profile_frame_inventory (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  frame_id uuid not null references public.profile_frame_catalog(id) on delete restrict,
  purchase_transaction_id uuid unique
    references public.coin_transactions(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint profile_frame_inventory_owner_frame_unique unique (owner_id, frame_id)
);

create table if not exists public.profile_frame_equipment (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  frame_id uuid not null references public.profile_frame_catalog(id) on delete restrict,
  equipped_at timestamptz not null default now()
);

create index if not exists profile_frame_inventory_owner_created_idx
  on public.profile_frame_inventory (owner_id, created_at desc);

create index if not exists profile_frame_equipment_frame_idx
  on public.profile_frame_equipment (frame_id);

insert into public.profile_frame_catalog (
  slug, title, description, coin_price, frame_type, is_active, sort_order
)
values
  ('water-flow', 'Water Flow', 'A cool, flowing current with a soft aqua glow.', 850, 'water_flow', true, 1),
  ('fire-flow', 'Fire Flow', 'A warm animated ember ring with a vivid flame trail.', 1250, 'fire_flow', true, 2)
on conflict (slug) do nothing;

alter table public.profile_frame_catalog enable row level security;
alter table public.profile_frame_inventory enable row level security;
alter table public.profile_frame_equipment enable row level security;

revoke all on public.profile_frame_catalog,
  public.profile_frame_inventory,
  public.profile_frame_equipment
from public, anon, authenticated;

grant select on public.profile_frame_catalog,
  public.profile_frame_inventory,
  public.profile_frame_equipment
to authenticated;

drop policy if exists profile_frame_catalog_read_active
  on public.profile_frame_catalog;
create policy profile_frame_catalog_read_active
  on public.profile_frame_catalog
  for select to authenticated
  using (
    is_active
    or private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists profile_frame_inventory_read_own
  on public.profile_frame_inventory;
create policy profile_frame_inventory_read_own
  on public.profile_frame_inventory
  for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists profile_frame_equipment_read_profiles
  on public.profile_frame_equipment;
create policy profile_frame_equipment_read_profiles
  on public.profile_frame_equipment
  for select to authenticated
  using (true);

create or replace function private.purchase_lumo_profile_frame(
  p_user_id uuid,
  p_frame_id uuid,
  p_idempotency_key text
)
returns table (inventory_id uuid, coin_balance bigint, transaction_id uuid)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_price bigint;
  v_frame_slug text;
  v_balance bigint;
  v_transaction_id uuid;
  v_inventory_id uuid;
  v_existing_reference uuid;
  v_existing_type text;
begin
  if auth.uid() is null or p_user_id is null or auth.uid() <> p_user_id then
    raise exception 'Authentication required for this account';
  end if;

  if p_frame_id is null then
    raise exception 'A profile frame is required';
  end if;

  if p_idempotency_key is null
     or char_length(p_idempotency_key) < 8
     or char_length(p_idempotency_key) > 128 then
    raise exception 'Invalid idempotency key';
  end if;

  select t.id, t.reference_id, t.transaction_type
    into v_transaction_id, v_existing_reference, v_existing_type
  from public.coin_transactions t
  where t.user_id = p_user_id
    and t.idempotency_key = p_idempotency_key;

  if found then
    if v_existing_type <> 'profile_frame_purchase'
       or v_existing_reference <> p_frame_id then
      raise exception 'This idempotency key was already used';
    end if;

    select i.id into v_inventory_id
    from public.profile_frame_inventory i
    where i.purchase_transaction_id = v_transaction_id;

    if v_inventory_id is null then
      raise exception 'The previous frame purchase is incomplete; contact support';
    end if;

    select w.balance into v_balance
    from public.coin_wallets w
    where w.user_id = p_user_id;

    return query select v_inventory_id, coalesce(v_balance, 0), v_transaction_id;
    return;
  end if;

  select f.coin_price, f.slug
    into v_price, v_frame_slug
  from public.profile_frame_catalog f
  where f.id = p_frame_id
    and f.is_active = true;

  if v_price is null then
    raise exception 'This profile frame is not available';
  end if;

  insert into public.coin_wallets (user_id, balance)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select w.balance into v_balance
  from public.coin_wallets w
  where w.user_id = p_user_id
  for update;

  select t.id, t.reference_id, t.transaction_type
    into v_transaction_id, v_existing_reference, v_existing_type
  from public.coin_transactions t
  where t.user_id = p_user_id
    and t.idempotency_key = p_idempotency_key;

  if found then
    if v_existing_type <> 'profile_frame_purchase'
       or v_existing_reference <> p_frame_id then
      raise exception 'This idempotency key was already used';
    end if;

    select i.id into v_inventory_id
    from public.profile_frame_inventory i
    where i.purchase_transaction_id = v_transaction_id;

    if v_inventory_id is null then
      raise exception 'The previous frame purchase is incomplete; contact support';
    end if;

    return query select v_inventory_id, v_balance, v_transaction_id;
    return;
  end if;

  if exists (
    select 1
    from public.profile_frame_inventory i
    where i.owner_id = p_user_id
      and i.frame_id = p_frame_id
  ) then
    raise exception 'You already own this profile frame';
  end if;

  if v_balance < v_price then
    raise exception 'Not enough LUMO Coins';
  end if;

  update public.coin_wallets
  set balance = balance - v_price,
      lifetime_spent = lifetime_spent + v_price,
      updated_at = now()
  where user_id = p_user_id
  returning balance into v_balance;

  insert into public.coin_transactions (
    user_id, transaction_type, delta, balance_after,
    reference_id, idempotency_key, metadata
  )
  values (
    p_user_id, 'profile_frame_purchase', -v_price, v_balance,
    p_frame_id, p_idempotency_key,
    pg_catalog.jsonb_build_object('frame_id', p_frame_id, 'frame_slug', v_frame_slug)
  )
  returning id into v_transaction_id;

  insert into public.profile_frame_inventory (
    owner_id, frame_id, purchase_transaction_id
  )
  values (p_user_id, p_frame_id, v_transaction_id)
  returning id into v_inventory_id;

  return query select v_inventory_id, v_balance, v_transaction_id;
end;
$function$;

create or replace function public.purchase_profile_frame(
  p_frame_id uuid,
  p_idempotency_key text
)
returns table (inventory_id uuid, coin_balance bigint, transaction_id uuid)
language sql
security invoker
set search_path = ''
as $function$
  select *
  from private.purchase_lumo_profile_frame(
    (select auth.uid()), p_frame_id, p_idempotency_key
  );
$function$;

create or replace function public.set_profile_frame_equipped(
  p_frame_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'Authentication required';
  end if;

  if p_frame_id is null then
    delete from public.profile_frame_equipment
    where user_id = (select auth.uid());
    return;
  end if;

  if not exists (
    select 1
    from public.profile_frame_inventory i
    where i.owner_id = (select auth.uid())
      and i.frame_id = p_frame_id
  ) then
    raise exception 'You do not own this profile frame';
  end if;

  insert into public.profile_frame_equipment (user_id, frame_id, equipped_at)
  values ((select auth.uid()), p_frame_id, now())
  on conflict (user_id) do update
    set frame_id = excluded.frame_id,
        equipped_at = excluded.equipped_at;
end;
$function$;

revoke all on function private.purchase_lumo_profile_frame(uuid, uuid, text)
  from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.purchase_lumo_profile_frame(uuid, uuid, text)
  to authenticated;

revoke all on function public.purchase_profile_frame(uuid, text) from public, anon;
revoke all on function public.set_profile_frame_equipped(uuid) from public, anon;
grant execute on function public.purchase_profile_frame(uuid, text) to authenticated;
grant execute on function public.set_profile_frame_equipped(uuid) to authenticated;

notify pgrst, 'reload schema';

commit;
