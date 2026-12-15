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
     or (
       p_result = 'paid'
       and nullif(pg_catalog.btrim(p_provider_transaction_id), '') is null
     ) then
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
          provider_transaction_id = p_provider_transaction_id,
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

revoke all on function private.finalize_lumo_coin_purchase_order(uuid, text, text, text, text)
  from public, anon, authenticated;

grant usage on schema private to service_role;
grant execute on function private.finalize_lumo_coin_purchase_order(uuid, text, text, text, text)
  to service_role;
