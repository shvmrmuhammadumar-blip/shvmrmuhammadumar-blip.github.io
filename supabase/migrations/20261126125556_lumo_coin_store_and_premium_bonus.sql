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
    'admin_adjustment'
  ));

create table if not exists public.lumo_coin_packages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+([_-][a-z0-9]+)*$'),
  title text not null check (char_length(title) between 2 and 80),
  coin_amount bigint not null check (coin_amount > 0),
  bonus_coins bigint not null default 0 check (bonus_coins >= 0),
  price_uzs bigint check (price_uzs is null or price_uzs > 0),
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lumo_monetization_settings (
  singleton boolean primary key default true check (singleton),
  coin_store_enabled boolean not null default false,
  premium_checkout_enabled boolean not null default false,
  premium_monthly_price_uzs bigint check (
    premium_monthly_price_uzs is null or premium_monthly_price_uzs > 0
  ),
  premium_monthly_coin_bonus bigint not null default 0 check (
    premium_monthly_coin_bonus >= 0
  ),
  premium_duration_days integer not null default 30 check (
    premium_duration_days = 30
  ),
  updated_at timestamptz not null default now()
);

insert into public.lumo_monetization_settings (singleton)
values (true)
on conflict (singleton) do nothing;

create table if not exists public.lumo_coin_purchase_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  package_id uuid not null references public.lumo_coin_packages(id) on delete restrict,
  provider text not null check (provider in ('payme', 'click')),
  environment text not null default 'live' check (environment in ('test', 'live')),
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'failed', 'cancelled', 'expired')),
  price_uzs bigint not null check (price_uzs > 0),
  coin_amount bigint not null check (coin_amount > 0),
  bonus_coins bigint not null default 0 check (bonus_coins >= 0),
  idempotency_key text not null check (char_length(idempotency_key) between 12 and 128),
  provider_payment_id text,
  provider_transaction_id text,
  checkout_url text,
  failure_code text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 minutes'),
  paid_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint lumo_coin_purchase_orders_user_idempotency_unique
    unique (user_id, idempotency_key),
  constraint lumo_coin_purchase_orders_paid_check
    check ((status = 'paid') = (paid_at is not null))
);

create index if not exists lumo_coin_packages_active_order_idx
  on public.lumo_coin_packages (is_active, sort_order, coin_amount);

create index if not exists lumo_coin_purchase_orders_user_created_idx
  on public.lumo_coin_purchase_orders (user_id, created_at desc);

create unique index if not exists lumo_coin_purchase_orders_provider_payment_unique
  on public.lumo_coin_purchase_orders (provider, provider_payment_id)
  where provider_payment_id is not null;

alter table public.lumo_coin_packages enable row level security;
alter table public.lumo_monetization_settings enable row level security;
alter table public.lumo_coin_purchase_orders enable row level security;

revoke all on public.lumo_coin_packages,
  public.lumo_monetization_settings,
  public.lumo_coin_purchase_orders
from public, anon, authenticated;

grant select on public.lumo_coin_packages,
  public.lumo_monetization_settings,
  public.lumo_coin_purchase_orders
to authenticated;

grant all on public.lumo_coin_packages,
  public.lumo_monetization_settings,
  public.lumo_coin_purchase_orders
to service_role;

drop policy if exists lumo_coin_packages_read_active_or_manager
  on public.lumo_coin_packages;
create policy lumo_coin_packages_read_active_or_manager
  on public.lumo_coin_packages
  for select to authenticated
  using (
    is_active
    or private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_coin_packages_manage
  on public.lumo_coin_packages;
create policy lumo_coin_packages_manage
  on public.lumo_coin_packages
  for all to authenticated
  using (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  )
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_monetization_settings_read
  on public.lumo_monetization_settings;
create policy lumo_monetization_settings_read
  on public.lumo_monetization_settings
  for select to authenticated
  using (true);

drop policy if exists lumo_monetization_settings_manage
  on public.lumo_monetization_settings;
create policy lumo_monetization_settings_manage
  on public.lumo_monetization_settings
  for all to authenticated
  using (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  )
  with check (
    private.has_platform_role('owner')
    or private.has_platform_role('developer')
    or private.has_platform_role('admin')
  );

drop policy if exists lumo_coin_purchase_orders_read_own
  on public.lumo_coin_purchase_orders;
create policy lumo_coin_purchase_orders_read_own
  on public.lumo_coin_purchase_orders
  for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function private.credit_lumo_coins(
  p_user_id uuid,
  p_amount bigint,
  p_transaction_type text,
  p_idempotency_key text,
  p_reference_id uuid default null,
  p_metadata jsonb default '{}'::jsonb
)
returns table (transaction_id uuid, coin_balance bigint)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_balance bigint;
  v_existing_id uuid;
  v_existing_type text;
  v_existing_delta bigint;
  v_existing_reference uuid;
  v_transaction_id uuid;
begin
  if p_user_id is null or p_amount is null or p_amount <= 0 then
    raise exception using errcode = '22023', message = 'A positive Coin credit is required.';
  end if;

  if p_transaction_type is null
     or p_transaction_type not in ('top_up', 'premium_bonus') then
    raise exception using errcode = '22023', message = 'Unsupported Coin credit type.';
  end if;

  if p_idempotency_key is null
     or char_length(p_idempotency_key) < 8
     or char_length(p_idempotency_key) > 128 then
    raise exception using errcode = '22023', message = 'Invalid Coin credit idempotency key.';
  end if;

  if p_metadata is null or pg_catalog.jsonb_typeof(p_metadata) <> 'object' then
    raise exception using errcode = '22023', message = 'Coin metadata must be a JSON object.';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || p_idempotency_key, 0)
  );

  insert into public.coin_wallets (user_id, balance)
  values (p_user_id, 0)
  on conflict (user_id) do nothing;

  select w.balance
    into v_balance
  from public.coin_wallets w
  where w.user_id = p_user_id
  for update;

  select t.id, t.transaction_type, t.delta, t.reference_id
    into v_existing_id, v_existing_type, v_existing_delta, v_existing_reference
  from public.coin_transactions t
  where t.user_id = p_user_id
    and t.idempotency_key = p_idempotency_key;

  if found then
    if v_existing_type <> p_transaction_type
       or v_existing_delta <> p_amount
       or v_existing_reference is distinct from p_reference_id then
      raise exception using errcode = '22023', message = 'This Coin credit key belongs to another transaction.';
    end if;

    return query select v_existing_id, v_balance;
    return;
  end if;

  update public.coin_wallets
    set balance = balance + p_amount,
        lifetime_credited = lifetime_credited + p_amount,
        updated_at = now()
  where user_id = p_user_id
  returning balance into v_balance;

  insert into public.coin_transactions (
    user_id, transaction_type, delta, balance_after,
    reference_id, idempotency_key, metadata
  )
  values (
    p_user_id, p_transaction_type, p_amount, v_balance,
    p_reference_id, p_idempotency_key, p_metadata
  )
  returning id into v_transaction_id;

  return query select v_transaction_id, v_balance;
end;
$function$;

create or replace function private.finalize_lumo_coin_purchase_order(
  p_order_id uuid,
  p_provider text,
  p_provider_transaction_id text,
  p_result text,
  p_failure_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_order public.lumo_coin_purchase_orders%rowtype;
  v_total_coins bigint;
begin
  if p_order_id is null
     or p_provider is null
     or p_provider not in ('payme', 'click')
     or p_result is null
     or p_result not in ('paid', 'failed', 'cancelled')
     or (p_result = 'paid' and nullif(pg_catalog.btrim(p_provider_transaction_id), '') is null) then
    raise exception using errcode = '22023', message = 'Invalid Coin payment completion payload.';
  end if;

  select *
    into v_order
  from public.lumo_coin_purchase_orders o
  where o.id = p_order_id
  for update;

  if not found then
    raise exception using errcode = 'P0002', message = 'Coin purchase order not found.';
  end if;

  if v_order.provider <> p_provider then
    raise exception using errcode = '22023', message = 'Payment provider does not match this Coin order.';
  end if;

  if v_order.status = 'paid' then
    return pg_catalog.jsonb_build_object(
      'success', true,
      'already_processed', true,
      'status', 'paid',
      'order_id', v_order.id
    );
  end if;

  if v_order.status <> 'pending' then
    return pg_catalog.jsonb_build_object(
      'success', true,
      'already_processed', true,
      'status', v_order.status,
      'order_id', v_order.id
    );
  end if;

  if p_result = 'paid' then
    v_total_coins := v_order.coin_amount + v_order.bonus_coins;

    perform c.transaction_id
    from private.credit_lumo_coins(
      v_order.user_id,
      v_total_coins,
      'top_up',
      'coin-order-' || v_order.id::text,
      v_order.id,
      pg_catalog.jsonb_build_object(
        'package_id', v_order.package_id,
        'base_coins', v_order.coin_amount,
        'bonus_coins', v_order.bonus_coins,
        'provider', v_order.provider
      )
    ) c;

    update public.lumo_coin_purchase_orders
      set status = 'paid',
          provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
          paid_at = now(),
          updated_at = now(),
          failure_code = null
    where id = v_order.id;

    return pg_catalog.jsonb_build_object(
      'success', true,
      'already_processed', false,
      'status', 'paid',
      'order_id', v_order.id,
      'coins_credited', v_total_coins
    );
  end if;

  update public.lumo_coin_purchase_orders
    set status = p_result,
        provider_transaction_id = coalesce(p_provider_transaction_id, provider_transaction_id),
        failure_code = left(coalesce(p_failure_code, p_result), 120),
        updated_at = now()
  where id = v_order.id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'already_processed', false,
    'status', p_result,
    'order_id', v_order.id
  );
end;
$function$;

create or replace function private.grant_lumo_premium_monthly_bonus(
  p_user_id uuid,
  p_reference_id uuid
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_bonus bigint;
begin
  if p_user_id is null or p_reference_id is null then
    raise exception using errcode = '22023', message = 'Premium bonus reference is required.';
  end if;

  select s.premium_monthly_coin_bonus
    into v_bonus
  from public.lumo_monetization_settings s
  where s.singleton = true;

  v_bonus := coalesce(v_bonus, 0);
  if v_bonus <= 0 then
    return 0;
  end if;

  perform c.transaction_id
  from private.credit_lumo_coins(
    p_user_id,
    v_bonus,
    'premium_bonus',
    'premium-bonus-' || p_reference_id::text,
    p_reference_id,
    pg_catalog.jsonb_build_object(
      'source', 'premium_monthly_bonus',
      'reference_id', p_reference_id
    )
  ) c;

  return v_bonus;
end;
$function$;

revoke all on function private.credit_lumo_coins(uuid, bigint, text, text, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function private.finalize_lumo_coin_purchase_order(uuid, text, text, text, text)
  from public, anon, authenticated;
revoke all on function private.grant_lumo_premium_monthly_bonus(uuid, uuid)
  from public, anon, authenticated;

grant usage on schema private to service_role;
grant execute on function private.credit_lumo_coins(uuid, bigint, text, text, uuid, jsonb)
  to service_role;
grant execute on function private.finalize_lumo_coin_purchase_order(uuid, text, text, text, text)
  to service_role;
grant execute on function private.grant_lumo_premium_monthly_bonus(uuid, uuid)
  to service_role;

notify pgrst, 'reload schema';

commit;
