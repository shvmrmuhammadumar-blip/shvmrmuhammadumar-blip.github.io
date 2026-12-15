begin;

alter table public.lumo_secret_codes
  add column if not exists code_value text,
  alter column code_hash drop not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'lumo_secret_codes_code_value_format_check'
      and conrelid = 'public.lumo_secret_codes'::regclass
  ) then
    alter table public.lumo_secret_codes
      add constraint lumo_secret_codes_code_value_format_check
      check (
        code_value is null
        or code_value ~ '^LUMO-[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$'
      );
  end if;
end
$$;

create unique index if not exists lumo_secret_codes_code_value_uidx
  on public.lumo_secret_codes (code_value)
  where code_value is not null;

do $migration$
declare
  v_definition text;
  v_old_validation text := $old$
  if p_code_hash is null or p_code_hash !~ '^[a-f0-9]{64}$' then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'invalid_code');
  end if;
$old$;
  v_new_validation text := $new$
  if p_code_hash is null or not (
    p_code_hash ~ '^[a-f0-9]{64}$'
    or p_code_hash ~ '^LUMO-[A-HJ-NP-Z2-9]{5}(-[A-HJ-NP-Z2-9]{5}){3}$'
  ) then
    return pg_catalog.jsonb_build_object('success', false, 'status', 'invalid_code');
  end if;
$new$;
  v_old_lookup text := 'where sc.code_hash = p_code_hash';
  v_new_lookup text := 'where sc.code_value = p_code_hash or sc.code_hash = p_code_hash';
begin
  select pg_catalog.pg_get_functiondef(
    'public.redeem_lumo_secret_code(uuid,text)'::regprocedure
  ) into v_definition;

  if position(v_old_validation in v_definition) = 0
     or position(v_old_lookup in v_definition) = 0 then
    raise exception 'Secret Code redemption function did not match the expected definition; migration aborted.';
  end if;

  v_definition := replace(v_definition, v_old_validation, v_new_validation);
  v_definition := replace(v_definition, v_old_lookup, v_new_lookup);
  execute v_definition;
end
$migration$;

notify pgrst, 'reload schema';

commit;
