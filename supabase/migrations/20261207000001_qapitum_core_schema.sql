-- Qapitum Non-Custodial Backend Schema, Strict RLS, and Reorg-Safe Indexing
-- IMPORTANT: Supabase is strictly non-custodial. It never stores plaintext PQ keys,
-- never bypasses onchain ML-DSA-44 verification, and never acts as sole source of truth for balances.

-- PostgreSQL 15+ includes gen_random_uuid() natively in pg_catalog.

-- Compatibility bootstrap for local PostgreSQL / PGlite test runners when Supabase auth schema is absent
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    create role service_role nologin bypassrls;
  end if;
end
$$;

create schema if not exists auth;

create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  created_at timestamptz not null default now()
);

create or replace function auth.uid()
returns uuid
language sql
stable
as $$
  select nullif(
    coalesce(
      current_setting('request.jwt.claim.sub', true),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
    ),
    ''
  )::uuid;
$$;

create or replace function auth.role()
returns text
language sql
stable
as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'),
    current_user
  );
$$;

grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
grant execute on function auth.role() to anon, authenticated, service_role;

-- 1. Profiles
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  primary_wallet_address text not null check (primary_wallet_address ~ '^0x[0-9a-fA-F]{40}$'),
  display_label text check (char_length(display_label) <= 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists idx_profiles_wallet_lower
  on public.profiles (lower(primary_wallet_address));

-- 2. SIWE Wallet Connections
create table if not exists public.wallet_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  wallet_address text not null check (wallet_address ~ '^0x[0-9a-fA-F]{40}$'),
  chain_id integer not null check (chain_id > 0),
  siwe_nonce text not null check (char_length(siwe_nonce) >= 16),
  last_verified_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, wallet_address, chain_id)
);

-- 3. Vault Registry
create table if not exists public.vault_registry (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  chain_id integer not null check (chain_id > 0),
  vault_address text not null check (vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  owner_address text not null check (owner_address ~ '^0x[0-9a-fA-F]{40}$'),
  pk_blob_address text not null check (pk_blob_address ~ '^0x[0-9a-fA-F]{40}$'),
  pk_blob_codehash text not null check (pk_blob_codehash ~ '^0x[0-9a-fA-F]{64}$'),
  tr_digest text not null check (tr_digest ~ '^0x[0-9a-fA-F]{64}$'),
  pq_public_key_fingerprint text not null check (pq_public_key_fingerprint ~ '^0x[0-9a-fA-F]{64}$'),
  fee_bps integer not null check (fee_bps >= 0 and fee_bps <= 1000),
  created_tx_hash text check (created_tx_hash is null or created_tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  created_block bigint check (created_block is null or created_block >= 0),
  canonical_reorged boolean not null default false,
  created_at timestamptz not null default now(),
  unique (chain_id, vault_address)
);
create index if not exists idx_vault_registry_user on public.vault_registry (user_id);
create index if not exists idx_vault_registry_owner on public.vault_registry (lower(owner_address));

-- 4. Vault Snapshots (derived historical mirror of onchain state)
create table if not exists public.vault_snapshots (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  vault_address text not null check (vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  block_number bigint not null check (block_number >= 0),
  block_hash text not null check (block_hash ~ '^0x[0-9a-fA-F]{64}$'),
  tracked_shares numeric(78, 0) not null check (tracked_shares >= 0),
  gross_position_assets numeric(78, 0) not null check (gross_position_assets >= 0),
  cost_basis_assets numeric(78, 0) not null check (cost_basis_assets >= 0),
  unrealized_gain_assets numeric(78, 0) not null check (unrealized_gain_assets >= 0),
  loss_carryforward_assets numeric(78, 0) not null check (loss_carryforward_assets >= 0),
  estimated_fee_assets numeric(78, 0) not null check (estimated_fee_assets >= 0),
  canonical_reorged boolean not null default false,
  recorded_at timestamptz not null default now(),
  unique (chain_id, vault_address, block_number)
);
create index if not exists idx_vault_snapshots_lookup
  on public.vault_snapshots (chain_id, lower(vault_address), block_number desc);

-- 5. Indexed Transactions (idempotent on (chain_id, tx_hash, log_index))
create table if not exists public.indexed_transactions (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  tx_hash text not null check (tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  log_index integer not null check (log_index >= 0),
  block_number bigint not null check (block_number >= 0),
  block_hash text not null check (block_hash ~ '^0x[0-9a-fA-F]{64}$'),
  vault_address text not null check (vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  event_type text not null check (
    event_type in ('vault_created', 'deposited', 'withdrawn', 'pq_key_rotated')
  ),
  assets_amount numeric(78, 0) not null default 0 check (assets_amount >= 0),
  shares_amount numeric(78, 0) not null default 0 check (shares_amount >= 0),
  fee_amount numeric(78, 0) not null default 0 check (fee_amount >= 0),
  relayer_fee_amount numeric(78, 0) not null default 0 check (relayer_fee_amount >= 0),
  used_nonce bigint check (used_nonce is null or used_nonce >= 0),
  canonical_reorged boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  unique (chain_id, tx_hash, log_index)
);
create index if not exists idx_indexed_tx_vault
  on public.indexed_transactions (chain_id, lower(vault_address), block_number desc);

-- 6. Yield Snapshots (public Morpho market telemetry)
create table if not exists public.yield_snapshots (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  morpho_vault_address text not null check (morpho_vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  vault_symbol text not null,
  block_number bigint not null check (block_number >= 0),
  total_assets numeric(78, 0) not null check (total_assets >= 0),
  available_liquidity numeric(78, 0) not null check (available_liquidity >= 0),
  net_apy_bps integer not null check (net_apy_bps >= 0 and net_apy_bps <= 100000),
  share_price_ray numeric(78, 0) not null check (share_price_ray > 0),
  recorded_at timestamptz not null default now(),
  unique (chain_id, morpho_vault_address, block_number)
);

-- 7. Protocol Metrics (public aggregate telemetry per network mode)
create table if not exists public.protocol_metrics (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  environment_mode text not null check (
    environment_mode in ('demo', 'testnet', 'mainnet-read-only')
  ),
  total_vaults bigint not null default 0 check (total_vaults >= 0),
  total_managed_assets numeric(78, 0) not null default 0 check (total_managed_assets >= 0),
  cumulative_fees_assets numeric(78, 0) not null default 0 check (cumulative_fees_assets >= 0),
  latest_indexed_block bigint not null default 0 check (latest_indexed_block >= 0),
  updated_at timestamptz not null default now(),
  unique (chain_id, environment_mode)
);

-- 8. Fee Events (realized yield fee audit log)
create table if not exists public.fee_events (
  id uuid primary key default gen_random_uuid(),
  chain_id integer not null check (chain_id > 0),
  tx_hash text not null check (tx_hash ~ '^0x[0-9a-fA-F]{64}$'),
  log_index integer not null check (log_index >= 0),
  block_number bigint not null check (block_number >= 0),
  vault_address text not null check (vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  gross_realized_gain numeric(78, 0) not null check (gross_realized_gain >= 0),
  loss_offset_applied numeric(78, 0) not null check (loss_offset_applied >= 0),
  chargeable_gain numeric(78, 0) not null check (chargeable_gain >= 0),
  protocol_fee_assets numeric(78, 0) not null check (protocol_fee_assets >= 0),
  fee_recipient text not null check (fee_recipient ~ '^0x[0-9a-fA-F]{40}$'),
  canonical_reorged boolean not null default false,
  occurred_at timestamptz not null default now(),
  unique (chain_id, tx_hash, log_index)
);

-- 9. Notifications
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  vault_address text check (vault_address is null or vault_address ~ '^0x[0-9a-fA-F]{40}$'),
  category text not null check (
    category in ('security', 'deposit', 'withdrawal', 'key_rotation', 'system')
  ),
  title text not null check (char_length(title) <= 140),
  body text not null check (char_length(body) <= 1000),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_notifications_user on public.notifications (user_id, created_at desc);

-- 10. User Preferences
create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  preferred_mode text not null default 'demo' check (
    preferred_mode in ('demo', 'testnet', 'mainnet-read-only')
  ),
  slippage_bps integer not null default 30 check (slippage_bps >= 1 and slippage_bps <= 500),
  relayer_enabled boolean not null default false,
  reduced_motion boolean not null default false,
  updated_at timestamptz not null default now()
);

-- 11. Encrypted Post-Quantum Key Backups (strictly client-side AES-256-GCM + Argon2id ciphertext)
create table if not exists public.encrypted_backups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  backup_label text not null check (char_length(backup_label) between 1 and 80),
  pq_algorithm text not null check (pq_algorithm in ('ML-DSA-44', 'ML-DSA-65')),
  public_key_fingerprint text not null check (public_key_fingerprint ~ '^0x[0-9a-fA-F]{64}$'),
  kdf_name text not null check (kdf_name = 'Argon2id'),
  kdf_memory_kib integer not null check (kdf_memory_kib >= 16384),
  kdf_iterations integer not null check (kdf_iterations >= 2),
  kdf_parallelism integer not null check (kdf_parallelism >= 1),
  kdf_salt_hex text not null check (kdf_salt_hex ~ '^[0-9a-fA-F]{32,128}$'),
  cipher_name text not null check (cipher_name = 'AES-256-GCM'),
  iv_hex text not null check (iv_hex ~ '^[0-9a-fA-F]{24}$'),
  aad_hex text not null check (aad_hex ~ '^[0-9a-fA-F]+$'),
  ciphertext_hex text not null check (char_length(ciphertext_hex) >= 96),
  storage_object_path text,
  format_version integer not null check (format_version = 1),
  created_at timestamptz not null default now(),
  rotated_at timestamptz,
  unique (user_id, public_key_fingerprint)
);

-- Reorg handler RPC (marks orphaned blocks above fork point as canonical_reorged = true)
create or replace function public.mark_reorged_from_block(
  p_chain_id integer,
  p_fork_block bigint
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  affected_rows integer := 0;
  c integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'mark_reorged_from_block requires service_role';
  end if;

  update public.indexed_transactions
     set canonical_reorged = true
   where chain_id = p_chain_id
     and block_number >= p_fork_block
     and canonical_reorged = false;
  get diagnostics c = row_count;
  affected_rows := affected_rows + c;

  update public.vault_snapshots
     set canonical_reorged = true
   where chain_id = p_chain_id
     and block_number >= p_fork_block
     and canonical_reorged = false;
  get diagnostics c = row_count;
  affected_rows := affected_rows + c;

  update public.fee_events
     set canonical_reorged = true
   where chain_id = p_chain_id
     and block_number >= p_fork_block
     and canonical_reorged = false;
  get diagnostics c = row_count;
  affected_rows := affected_rows + c;

  return affected_rows;
end;
$$;

-- Table grants (RLS still enforces row-level access)
grant select, insert, update, delete on public.profiles to authenticated, service_role;
grant select, insert, update, delete on public.wallet_connections to authenticated, service_role;
grant select, insert, update on public.vault_registry to authenticated, service_role;
grant select on public.vault_snapshots to authenticated, service_role;
grant insert, update, delete on public.vault_snapshots to service_role;
grant select on public.indexed_transactions to authenticated, service_role;
grant insert, update, delete on public.indexed_transactions to service_role;
grant select on public.fee_events to authenticated, service_role;
grant insert, update, delete on public.fee_events to service_role;
grant select on public.yield_snapshots to anon, authenticated, service_role;
grant insert, update, delete on public.yield_snapshots to service_role;
grant select on public.protocol_metrics to anon, authenticated, service_role;
grant insert, update, delete on public.protocol_metrics to service_role;
grant select, insert, update, delete on public.notifications to authenticated, service_role;
grant select, insert, update, delete on public.user_preferences to authenticated, service_role;
grant select, insert, update, delete on public.encrypted_backups to authenticated, service_role;
grant execute on function public.mark_reorged_from_block(integer, bigint) to authenticated, service_role;

-- Enable & Force Row Level Security across all 11 tables
alter table public.profiles enable row level security;
alter table public.profiles force row level security;

alter table public.wallet_connections enable row level security;
alter table public.wallet_connections force row level security;

alter table public.vault_registry enable row level security;
alter table public.vault_registry force row level security;

alter table public.vault_snapshots enable row level security;
alter table public.vault_snapshots force row level security;

alter table public.indexed_transactions enable row level security;
alter table public.indexed_transactions force row level security;

alter table public.yield_snapshots enable row level security;
alter table public.yield_snapshots force row level security;

alter table public.protocol_metrics enable row level security;
alter table public.protocol_metrics force row level security;

alter table public.fee_events enable row level security;
alter table public.fee_events force row level security;

alter table public.notifications enable row level security;
alter table public.notifications force row level security;

alter table public.user_preferences enable row level security;
alter table public.user_preferences force row level security;

alter table public.encrypted_backups enable row level security;
alter table public.encrypted_backups force row level security;

-- RLS Policies: profiles
create policy profiles_owner_select on public.profiles
  for select to authenticated using (id = auth.uid());
create policy profiles_owner_insert on public.profiles
  for insert to authenticated with check (id = auth.uid());
create policy profiles_owner_update on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- RLS Policies: wallet_connections
create policy wallet_connections_owner_all on public.wallet_connections
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- RLS Policies: vault_registry (strictly scoped to authenticated owner of user_id)
create policy vault_registry_owner_select on public.vault_registry
  for select to authenticated using (user_id = auth.uid());
create policy vault_registry_owner_insert on public.vault_registry
  for insert to authenticated with check (user_id = auth.uid());
create policy vault_registry_owner_update on public.vault_registry
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- RLS Policies: vault_snapshots (owner read-only via vault_registry)
create policy vault_snapshots_owner_select on public.vault_snapshots
  for select to authenticated
  using (
    exists (
      select 1
        from public.vault_registry vr
       where vr.chain_id = vault_snapshots.chain_id
         and lower(vr.vault_address) = lower(vault_snapshots.vault_address)
         and vr.user_id = auth.uid()
    )
  );

-- RLS Policies: indexed_transactions (owner read-only via vault_registry)
create policy indexed_transactions_owner_select on public.indexed_transactions
  for select to authenticated
  using (
    exists (
      select 1
        from public.vault_registry vr
       where vr.chain_id = indexed_transactions.chain_id
         and lower(vr.vault_address) = lower(indexed_transactions.vault_address)
         and vr.user_id = auth.uid()
    )
  );

-- RLS Policies: fee_events (owner read-only via vault_registry)
create policy fee_events_owner_select on public.fee_events
  for select to authenticated
  using (
    exists (
      select 1
        from public.vault_registry vr
       where vr.chain_id = fee_events.chain_id
         and lower(vr.vault_address) = lower(fee_events.vault_address)
         and vr.user_id = auth.uid()
    )
  );

-- RLS Policies: public read-only transparency tables
create policy yield_snapshots_public_select on public.yield_snapshots
  for select to anon, authenticated using (true);

create policy protocol_metrics_public_select on public.protocol_metrics
  for select to anon, authenticated using (true);

-- RLS Policies: notifications
create policy notifications_owner_select on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy notifications_owner_update on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_owner_delete on public.notifications
  for delete to authenticated using (user_id = auth.uid());

-- RLS Policies: user_preferences
create policy user_preferences_owner_all on public.user_preferences
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- RLS Policies: encrypted_backups (strict user isolation; ciphertext only)
create policy encrypted_backups_owner_all on public.encrypted_backups
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Optional Supabase Storage private bucket policies (when storage schema exists on Supabase)
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('pq-key-backups', 'pq-key-backups', false, 524288, array['application/json', 'application/octet-stream'])
    on conflict (id) do update set public = false;
  end if;
end
$$;
