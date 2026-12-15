create unique index if not exists lumo_secret_codes_name_normalized_uidx
  on public.lumo_secret_codes (pg_catalog.lower(pg_catalog.btrim(name)))
  where name is not null and pg_catalog.btrim(name) <> '';

CREATE OR REPLACE FUNCTION public.redeem_lumo_secret_code(p_user_id uuid, p_code_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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

  if p_code_hash is null
     or pg_catalog.btrim(p_code_hash) = ''
     or pg_catalog.char_length(pg_catalog.btrim(p_code_hash)) > 80 then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'invalid_code');
  end if;

  select sc.*
    into v_code
  from public.lumo_secret_codes sc
  where sc.code_value = p_code_hash
     or sc.code_hash = p_code_hash
     or pg_catalog.upper(pg_catalog.btrim(sc.name)) = pg_catalog.upper(pg_catalog.btrim(p_code_hash))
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
