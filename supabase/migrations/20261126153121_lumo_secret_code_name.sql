alter table public.lumo_secret_codes
  add column if not exists name text not null default 'Secret Code';

comment on column public.lumo_secret_codes.name is 'Staff-facing label used to identify a Secret Code campaign. The redeemable code remains separately generated and hashed.';
