# Supabase Non-Custodial Backend Architecture

## 1. Trust Boundary Principle

Supabase is treated as an **untrusted convenience layer**. Compromise or complete outage of Supabase must never:
- Expose a user's post-quantum secret key or recovery passphrase
- Forge a vault withdrawal or key rotation
- Prevent a user from interacting directly with Robinhood Chain RPCs using a local JSON recovery file

## 2. Database Schema & Row-Level Security (`20261207000001_qapitum_core_schema.sql`)

All 11 tables enforce both `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY`:

- **Private User-Scoped Tables (`auth.uid() = user_id`):**
  - `user_profiles`
  - `wallet_links`
  - `siwe_nonces` (service-role managed)
  - `pq_public_keys`
  - `encrypted_key_backups` (enforces `kdf_algorithm = 'Argon2id'`, `kdf_memory_kib >= 19456`, `cipher_algorithm = 'AES-256-GCM'`, and `octet_length(iv_hex) >= 24`)
  - `device_sessions`
  - `relayer_requests`
  - `security_audit_logs`
- **Public Transparency Tables (`SELECT` public, writes restricted to service-role indexers):**
  - `vault_registry`
  - `vault_positions_snapshots`
  - `vault_transactions` (deduplicated by `(chain_id, tx_hash, log_index)` with chain-reorg rollback via `mark_reorged_from_block`)
  - `morpho_market_snapshots`

## 3. Automated PGlite Verification

Run `pnpm test:supabase` to execute `supabase/tests/rls.test.ts` on an embedded WebAssembly PostgreSQL engine (`@electric-sql/pglite`), proving cross-user isolation, KDF floor enforcement, duplicate-event idempotency, and chain-reorg handling without touching external shared databases.
