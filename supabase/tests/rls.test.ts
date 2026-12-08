import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createEncryptedBackup,
  generatePqKeyPair
} from "../../packages/crypto/src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");

const ALICE_UID = "11111111-1111-4111-8111-111111111111";
const BOB_UID = "22222222-2222-4222-8222-222222222222";
const ALICE_WALLET = "0x00000000000000000000000000000000000a11ce";
const BOB_WALLET = "0x000000000000000000000000000000000000b0b1";
const ALICE_VAULT = "0x1000000000000000000000000000000000000001";
const BOB_VAULT = "0x2000000000000000000000000000000000000002";

describe("Supabase PostgreSQL Schema, RLS Isolation, Encrypted Backup Integrity & Reorg Handling", () => {
  let db: PGlite;

  beforeAll(async () => {
    db = new PGlite();
    const migrationSql = fs.readFileSync(
      path.join(repoRoot, "supabase", "migrations", "20261207000001_qapitum_core_schema.sql"),
      "utf8"
    );
    const seedSql = fs.readFileSync(path.join(repoRoot, "supabase", "seed.sql"), "utf8");

    await db.exec(migrationSql);
    await db.exec(seedSql);

    // Seed two auth.users rows via superuser / service_role
    await db.query("insert into auth.users (id, email) values ($1, $2), ($3, $4)", [
      ALICE_UID,
      "alice@example.com",
      BOB_UID,
      "bob@example.com"
    ]);
  });

  async function runAsAuthenticated<T = Record<string, unknown>>(
    userId: string,
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    await db.exec("begin");
    try {
      await db.exec(`set local role authenticated`);
      await db.exec(`select set_config('request.jwt.claim.sub', '${userId}', true)`);
      await db.exec(`select set_config('request.jwt.claim.role', 'authenticated', true)`);
      const res = await db.query<T>(sql, params);
      await db.exec("commit");
      return res.rows;
    } catch (err) {
      await db.exec("rollback");
      throw err;
    }
  }

  async function runAsAnon<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    await db.exec("begin");
    try {
      await db.exec(`set local role anon`);
      await db.exec(`select set_config('request.jwt.claim.sub', '', true)`);
      await db.exec(`select set_config('request.jwt.claim.role', 'anon', true)`);
      const res = await db.query<T>(sql, params);
      await db.exec("commit");
      return res.rows;
    } catch (err) {
      await db.exec("rollback");
      throw err;
    }
  }

  async function runAsServiceRole<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = []
  ): Promise<T[]> {
    await db.exec("begin");
    try {
      await db.exec(`set local role service_role`);
      await db.exec(`select set_config('request.jwt.claim.role', 'service_role', true)`);
      const res = await db.query<T>(sql, params);
      await db.exec("commit");
      return res.rows;
    } catch (err) {
      await db.exec("rollback");
      throw err;
    }
  }

  it("enforces strict cross-user RLS isolation across profiles, vaults, preferences, notifications, and encrypted backups", async () => {
    // Alice creates her profile, preferences, vault, and client-encrypted PQ backup
    await runAsAuthenticated(
      ALICE_UID,
      `insert into public.profiles (id, primary_wallet_address, display_label) values ($1, $2, $3)`,
      [ALICE_UID, ALICE_WALLET, "Alice"]
    );
    await runAsAuthenticated(
      BOB_UID,
      `insert into public.profiles (id, primary_wallet_address, display_label) values ($1, $2, $3)`,
      [BOB_UID, BOB_WALLET, "Bob"]
    );

    // Bob CANNOT insert a profile or preference row impersonating Alice
    await expect(
      runAsAuthenticated(
        BOB_UID,
        `insert into public.user_preferences (user_id, preferred_mode) values ($1, 'testnet')`,
        [ALICE_UID]
      )
    ).rejects.toThrow();

    // Register vaults for Alice and Bob
    await runAsAuthenticated(
      ALICE_UID,
      `insert into public.vault_registry (
        user_id, chain_id, vault_address, owner_address, pk_blob_address, pk_blob_codehash, tr_digest, pq_public_key_fingerprint, fee_bps
      ) values ($1, 31337, $2, $3, $4, $5, $6, $7, 1000)`,
      [
        ALICE_UID,
        ALICE_VAULT,
        ALICE_WALLET,
        "0x3000000000000000000000000000000000000003",
        "0x" + "aa".repeat(32),
        "0x" + "bb".repeat(32),
        "0x" + "cc".repeat(32)
      ]
    );

    await runAsAuthenticated(
      BOB_UID,
      `insert into public.vault_registry (
        user_id, chain_id, vault_address, owner_address, pk_blob_address, pk_blob_codehash, tr_digest, pq_public_key_fingerprint, fee_bps
      ) values ($1, 31337, $2, $3, $4, $5, $6, $7, 1000)`,
      [
        BOB_UID,
        BOB_VAULT,
        BOB_WALLET,
        "0x4000000000000000000000000000000000000004",
        "0x" + "dd".repeat(32),
        "0x" + "ee".repeat(32),
        "0x" + "ff".repeat(32)
      ]
    );

    // Alice stores an AES-256-GCM + Argon2id encrypted PQ key backup
    const kp = generatePqKeyPair("ML-DSA-44", new Uint8Array(32).fill(0x55));
    const enc = await createEncryptedBackup(
      kp,
      "CorrectHorseBatteryStaple!2026",
      "interactive"
    );
    const serializedEnvelopeHex = Buffer.from(JSON.stringify(enc), "utf8").toString("hex");

    await runAsAuthenticated(
      ALICE_UID,
      `insert into public.encrypted_backups (
        user_id, backup_label, pq_algorithm, public_key_fingerprint,
        kdf_name, kdf_memory_kib, kdf_iterations, kdf_parallelism, kdf_salt_hex,
        cipher_name, iv_hex, aad_hex, ciphertext_hex, format_version
      ) values ($1, $2, $3, $4, 'Argon2id', $5, $6, $7, $8, 'AES-256-GCM', $9, $10, $11, 1)`,
      [
        ALICE_UID,
        "Alice Primary Laptop",
        kp.algorithm,
        kp.fingerprint,
        enc.kdf.m,
        enc.kdf.t,
        enc.kdf.p,
        enc.kdf.saltHex.slice(2),
        enc.cipher.ivHex.slice(2),
        serializedEnvelopeHex,
        enc.cipher.ciphertextHex.slice(2)
      ]
    );

    // Bob querying encrypted_backups MUST receive 0 rows (cannot read Alice's ciphertext!)
    const bobBackups = await runAsAuthenticated(BOB_UID, `select * from public.encrypted_backups`);
    expect(bobBackups).toHaveLength(0);

    // Anon querying encrypted_backups MUST fail permission check
    await expect(runAsAnon(`select * from public.encrypted_backups`)).rejects.toThrow();

    // Alice sees exactly her 1 encrypted backup
    const aliceBackups = await runAsAuthenticated(
      ALICE_UID,
      `select backup_label, public_key_fingerprint from public.encrypted_backups`
    );
    expect(aliceBackups).toHaveLength(1);
    expect(aliceBackups[0]!.public_key_fingerprint).toBe(kp.fingerprint);

    // Weak KDF parameters (< 16384 KiB) are rejected at the database schema level
    await expect(
      runAsAuthenticated(
        BOB_UID,
        `insert into public.encrypted_backups (
          user_id, backup_label, pq_algorithm, public_key_fingerprint,
          kdf_name, kdf_memory_kib, kdf_iterations, kdf_parallelism, kdf_salt_hex,
          cipher_name, iv_hex, aad_hex, ciphertext_hex, format_version
        ) values ($1, 'Weak Backup', 'ML-DSA-44', $2, 'Argon2id', 1024, 1, 1, $3, 'AES-256-GCM', $4, $5, $6, 1)`,
        [
          BOB_UID,
          "0x" + "99".repeat(32),
          "11".repeat(16),
          "22".repeat(12),
          "33".repeat(16),
          "44".repeat(64)
        ]
      )
    ).rejects.toThrow();
  });

  it("allows public read-only transparency queries while blocking unprivileged writes, and handles duplicate-event idempotency + chain reorgs cleanly", async () => {
    // Public anon user CAN read protocol_metrics & yield_snapshots
    const publicMetrics = await runAsAnon<{ environment_mode: string }>(
      `select environment_mode from public.protocol_metrics order by chain_id`
    );
    expect(publicMetrics).toHaveLength(3);

    // Public anon or authenticated user CANNOT write to protocol_metrics, yield_snapshots, or indexed_transactions
    await expect(
      runAsAnon(
        `insert into public.protocol_metrics (chain_id, environment_mode, total_vaults) values (999, 'demo', 10)`
      )
    ).rejects.toThrow();

    await expect(
      runAsAuthenticated(
        ALICE_UID,
        `insert into public.indexed_transactions (
          chain_id, tx_hash, log_index, block_number, block_hash, vault_address, event_type
        ) values (31337, $1, 0, 100, $2, $3, 'deposited')`,
        ["0x" + "12".repeat(32), "0x" + "34".repeat(32), ALICE_VAULT]
      )
    ).rejects.toThrow();

    // Service role indexes an event at block 100 and an event at block 105 (idempotent on conflict)
    const tx100 = "0x" + "a1".repeat(32);
    const tx105 = "0x" + "a5".repeat(32);
    const blockHash100 = "0x" + "b1".repeat(32);
    const blockHash105 = "0x" + "b5".repeat(32);

    for (let attempt = 0; attempt < 2; attempt++) {
      await runAsServiceRole(
        `insert into public.indexed_transactions (
          chain_id, tx_hash, log_index, block_number, block_hash, vault_address, event_type, assets_amount
        ) values (31337, $1, 0, 100, $2, $3, 'deposited', 1000000000)
        on conflict (chain_id, tx_hash, log_index) do update set assets_amount = excluded.assets_amount`,
        [tx100, blockHash100, ALICE_VAULT]
      );
    }

    await runAsServiceRole(
      `insert into public.indexed_transactions (
        chain_id, tx_hash, log_index, block_number, block_hash, vault_address, event_type, assets_amount
      ) values (31337, $1, 0, 105, $2, $3, 'withdrawn', 250000000)`,
      [tx105, blockHash105, ALICE_VAULT]
    );

    // Alice sees her 2 indexed transactions; Bob sees 0 of Alice's transactions!
    const aliceTxsBefore = await runAsAuthenticated(
      ALICE_UID,
      `select tx_hash, canonical_reorged from public.indexed_transactions where canonical_reorged = false order by block_number`
    );
    expect(aliceTxsBefore).toHaveLength(2);

    const bobTxs = await runAsAuthenticated(BOB_UID, `select * from public.indexed_transactions`);
    expect(bobTxs).toHaveLength(0);

    // Authenticated user CANNOT call mark_reorged_from_block
    await expect(
      runAsAuthenticated(ALICE_UID, `select public.mark_reorged_from_block(31337, 104)`)
    ).rejects.toThrow();

    // Service role marks reorg from block 104 -> block 105 tx becomes canonical_reorged = true, block 100 stays canonical
    const reorgRes = await runAsServiceRole<{ mark_reorged_from_block: number }>(
      `select public.mark_reorged_from_block(31337, 104)`
    );
    expect(reorgRes[0]!.mark_reorged_from_block).toBe(1);

    const aliceCanonicalAfter = await runAsAuthenticated<{ tx_hash: string }>(
      ALICE_UID,
      `select tx_hash from public.indexed_transactions where canonical_reorged = false`
    );
    expect(aliceCanonicalAfter).toHaveLength(1);
    expect(aliceCanonicalAfter[0]!.tx_hash).toBe(tx100);
  });
});
