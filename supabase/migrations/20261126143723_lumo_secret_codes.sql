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
    'admin_adjustment'
  ));

create table if not exists public.lumo_secret_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (code_hash ~ '^[a-f0-9]{64}$'),
  code_hint text not null check (char_length(code_hint) between 8 and 40),
  reward_type text not null check (reward_type in ('coins', 'gift', 'combo')),
  coin_amount bigint not null default 0 check (coin_amount >= 0),
  gift_id uuid references public.gift_catalog(id) on delete restrict,
  max_redemptions integer check (max_redemptions is null or max_redemptions between 1 and 1000000),
  redemption_count integer not null default 0 check (redemption_count >= 0),
  expires_at timestamptz,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  revoked_by uuid references public.profiles(id) on delete set null,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lumo_secret_codes_reward_shape_check check (
    (reward_type = 'coins' and coin_amount > 0 and gift_id is null)
    or (reward_type = 'gift' and coin_amount = 0 and gift_id is not null)
    or (reward_type = 'combo' and coin_amount > 0 and gift_id is not null)
  ),
  constraint lumo_secret_codes_usage_check check (
    max_redemptions is null or redemption_count <= max_redemptions
  ),
  constraint lumo_secret_codes_revocation_check check (
    (revoked_at is null and revoked_by is null)
    or (revoked_at is not null and revoked_by is not null and is_active = false)
  )
);

create table if not exists public.lumo_secret_code_redemptions (
  id uuid primary key default gen_random_uuid(),
  secret_code_id uuid not null references public.lumo_secret_codes(id) on delete restrict,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reward_type text not null check (reward_type in ('coins', 'gift', 'combo')),
  coins_awarded bigint not null default 0 check (coins_awarded >= 0),
  gift_id uuid references public.gift_catalog(id) on delete restrict,
  coin_transaction_id uuid unique references public.coin_transactions(id) on delete set null,
  gift_inventory_id uuid unique references public.gift_inventory(id) on delete set null,
  redeemed_at timestamptz not null default now(),
  constraint lumo_secret_code_redemptions_once_per_user unique (secret_code_id, user_id),
  constraint lumo_secret_code_redemptions_reward_shape_check check (
    (reward_type = 'coins' and coins_awarded > 0 and gift_id is null and gift_inventory_id is null)
    or (reward_type = 'gift' and coins_awarded = 0 and gift_id is not null and gift_inventory_id is not null)
    or (reward_type = 'combo' and coins_awarded > 0 and gift_id is not null and gift_inventory_id is not null)
  )
);

create index if not exists lumo_secret_codes_created_idx
  on public.lumo_secret_codes (created_at desc);

create index if not exists lumo_secret_code_redemptions_user_created_idx
  on public.lumo_secret_code_redemptions (user_id, redeemed_at desc);

create index if not exists lumo_secret_code_redemptions_code_idx
  on public.lumo_secret_code_redemptions (secret_code_id, redeemed_at desc);

alter table public.lumo_secret_codes enable row level security;
alter table public.lumo_secret_code_redemptions enable row level security;

revoke all on public.lumo_secret_codes, public.lumo_secret_code_redemptions
  from public, anon, authenticated;

grant all on public.lumo_secret_codes, public.lumo_secret_code_redemptions
  to service_role;

drop policy if exists lumo_secret_codes_block_client
  on public.lumo_secret_codes;
create policy lumo_secret_codes_block_client
  on public.lumo_secret_codes
  for all to anon, authenticated
  using (false)
  with check (false);

drop policy if exists lumo_secret_code_redemptions_block_client
  on public.lumo_secret_code_redemptions;
create policy lumo_secret_code_redemptions_block_client
  on public.lumo_secret_code_redemptions
  for all to anon, authenticated
  using (false)
  with check (false);

create or replace function public.redeem_lumo_secret_code(p_user_id uuid, p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := p_user_id;
  v_code public.lumo_secret_codes%rowtype;
  v_redemption_id uuid;
  v_inventory_id uuid;
  v_transaction_id uuid;
  v_coin_balance bigint;
  v_gift_title text;
  v_idempotency_key text;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required.';
  end if;

  if p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'invalid_code');
  end if;

  select sc.*
    into v_code
  from public.lumo_secret_codes sc
  where sc.code_hash = p_code_hash
  for update;

  if not found then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'invalid_code');
  end if;

  if not v_code.is_active or v_code.revoked_at is not null then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'inactive_code');
  end if;

  if v_code.expires_at is not null and v_code.expires_at <= now() then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'expired_code');
  end if;

  if v_code.max_redemptions is not null
     and v_code.redemption_count >= v_code.max_redemptions then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'usage_limit_reached');
  end if;

  if exists (
    select 1
    from public.lumo_secret_code_redemptions r
    where r.secret_code_id = v_code.id
      and r.user_id = v_user_id
  ) then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'already_redeemed');
  end if;

  if v_code.gift_id is not null then
    select g.title
      into v_gift_title
    from public.gift_catalog g
    where g.id = v_code.gift_id;
    if not found then
      return pg_catalog.jsonb_build_object('success', false, 'status', 'reward_unavailable');
    end if;
  end if;

  v_redemption_id := pg_catalog.gen_random_uuid();

  if v_code.coin_amount > 0 then
    insert into public.coin_wallets (user_id, balance)
    values (v_user_id, 0)
    on conflict (user_id) do nothing;

    update public.coin_wallets
      set balance = balance + v_code.coin_amount,
          lifetime_credited = lifetime_credited + v_code.coin_amount,
          updated_at = now()
    where user_id = v_user_id
    returning balance into v_coin_balance;

    v_idempotency_key := 'secret-code-' || v_code.id::text || '-' || v_user_id::text;

    insert into public.coin_transactions (
      user_id, transaction_type, delta, balance_after,
      reference_id, idempotency_key, metadata
    )
    values (
      v_user_id,
      'secret_code_reward',
      v_code.coin_amount,
      v_coin_balance,
      v_code.id,
      v_idempotency_key,
      pg_catalog.jsonb_build_object(
        'source', 'secret_code',
        'secret_code_id', v_code.id,
        'code_hint', v_code.code_hint,
        'redemption_id', v_redemption_id
      )
    )
    returning id into v_transaction_id;

  else
    select w.balance
      into v_coin_balance
    from public.coin_wallets w
    where w.user_id = v_user_id;
    v_coin_balance := coalesce(v_coin_balance, 0);
  end if;

  if v_code.gift_id is not null then
    insert into public.gift_inventory (
      gift_id, owner_id, source, acquired_from
    )
    values (
      v_code.gift_id, v_user_id, 'admin_grant', v_code.created_by
    )
    returning id into v_inventory_id;

  end if;

  insert into public.lumo_secret_code_redemptions (
    id, secret_code_id, user_id, reward_type, coins_awarded,
    gift_id, coin_transaction_id, gift_inventory_id
  )
  values (
    v_redemption_id, v_code.id, v_user_id, v_code.reward_type,
    v_code.coin_amount, v_code.gift_id, v_transaction_id, v_inventory_id
  );

  update public.lumo_secret_codes
    set redemption_count = redemption_count + 1,
        updated_at = now()
  where id = v_code.id;

  return pg_catalog.jsonb_build_object(
    'success', true,
    'status', 'redeemed',
    'reward_type', v_code.reward_type,
    'coins_awarded', v_code.coin_amount,
    'coin_balance', coalesce(v_coin_balance, 0),
    'gift_id', v_code.gift_id,
    'gift_title', v_gift_title,
    'gift_inventory_id', v_inventory_id,
    'redemption_id', v_redemption_id
  );
end;
$function$;

revoke all on function public.redeem_lumo_secret_code(uuid, text)
  from public, anon, authenticated;

grant execute on function public.redeem_lumo_secret_code(uuid, text)
  to service_role;

notify pgrst, 'reload schema';

commit;
