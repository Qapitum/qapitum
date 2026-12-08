import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { EncryptedRecoveryBackupV1 } from "@qapitum/crypto";

export interface SupabaseSyncOptions {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
}

/**
 * Optional, offline-resilient non-custodial Supabase coordinator.
 * If Supabase credentials are absent or unreachable, every method degrades cleanly
 * so vault operations, local PQ signing, and local encrypted file backups remain 100% functional.
 */
export class QapitumSupabaseCoordinator {
  public readonly client: SupabaseClient | null;
  public readonly isConfigured: boolean;

  constructor(options: SupabaseSyncOptions = {}) {
    const url = options.supabaseUrl?.trim();
    const key = options.supabaseAnonKey?.trim();
    if (url && key && url.startsWith("http")) {
      this.client = createClient(url, key, {
        auth: { persistSession: true, autoRefreshToken: true }
      });
      this.isConfigured = true;
    } else {
      this.client = null;
      this.isConfigured = false;
    }
  }

  /**
   * Defense-in-depth guard ensuring only authenticated AES-256-GCM + Argon2id ciphertext
   * envelopes ever cross the client boundary toward remote backup storage.
   */
  public static assertCiphertextOnlyEnvelope(backup: EncryptedRecoveryBackupV1): void {
    const raw = JSON.stringify(backup);
    if (
      backup.format !== "qapitum-pq-backup-v1" ||
      backup.version !== 1 ||
      backup.kdf?.algorithm !== "Argon2id" ||
      backup.kdf?.m < 16384 ||
      backup.cipher?.algorithm !== "AES-256-GCM" ||
      !backup.cipher?.ciphertextHex ||
      raw.includes("secretKey") ||
      raw.includes("seedHex")
    ) {
      throw new Error(
        "Refusing remote backup upload: payload failed client-side AES-256-GCM + Argon2id envelope verification"
      );
    }
  }

  public async uploadEncryptedBackup(
    userId: string,
    label: string,
    backup: EncryptedRecoveryBackupV1
  ): Promise<{ syncedRemotely: boolean; error?: string }> {
    QapitumSupabaseCoordinator.assertCiphertextOnlyEnvelope(backup);

    if (!this.client || !this.isConfigured) {
      return {
        syncedRemotely: false,
        error: "Supabase remote sync is not configured; download local encrypted backup file instead."
      };
    }

    try {
      const envelopeHex = Array.from(new TextEncoder().encode(JSON.stringify(backup)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");

      const { error } = await this.client.from("encrypted_backups").upsert(
        {
          user_id: userId,
          backup_label: label,
          pq_algorithm: backup.algorithm,
          public_key_fingerprint: backup.fingerprint,
          kdf_name: "Argon2id",
          kdf_memory_kib: backup.kdf.m,
          kdf_iterations: backup.kdf.t,
          kdf_parallelism: backup.kdf.p,
          kdf_salt_hex: backup.kdf.saltHex.replace(/^0x/, ""),
          cipher_name: "AES-256-GCM",
          iv_hex: backup.cipher.ivHex.replace(/^0x/, ""),
          aad_hex: envelopeHex,
          ciphertext_hex: backup.cipher.ciphertextHex.replace(/^0x/, ""),
          format_version: 1
        },
        { onConflict: "user_id,public_key_fingerprint" }
      );

      if (error) {
        return { syncedRemotely: false, error: error.message };
      }
      return { syncedRemotely: true };
    } catch (err) {
      return {
        syncedRemotely: false,
        error: err instanceof Error ? err.message : "Remote sync unreachable"
      };
    }
  }
}
