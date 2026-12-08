import { gcm } from "@noble/ciphers/aes.js";
import { argon2idAsync } from "@noble/hashes/argon2.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { ml_dsa44, ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { ml_kem768 } from "@noble/post-quantum/ml-kem.js";
import { bytesToHex, hexToBytes, keccak256, type Hex } from "viem";
import { ML_DSA_SPECS, ML_KEM_768_SPECS, type PqAlgorithm } from "./constants.js";
import {
  generatePqKeyPair,
  signPqMessage,
  verifyPqSignature,
  zeroizeBytes,
  type QapitumPqKeyPair,
} from "./mldsa.js";

export type Argon2Profile = "production" | "interactive" | "test";

export interface Argon2Params {
  t: number;
  m: number; // KiB
  p: number;
  dkLen: 32;
}

export const ARGON2_PROFILES: Record<Argon2Profile, Argon2Params> = {
  production: { t: 3, m: 65536, p: 1, dkLen: 32 }, // 64 MiB RFC 9106 second-option hardened browser/desktop profile
  interactive: { t: 2, m: 19456, p: 1, dkLen: 32 }, // 19 MiB OWASP minimum Argon2id recommendation
  test: { t: 2, m: 1024, p: 1, dkLen: 32 }, // Fast deterministic unit-test profile
} as const;

export interface EncryptedRecoveryBackupV1 {
  format: "qapitum-pq-backup-v1";
  version: 1;
  algorithm: PqAlgorithm;
  publicKeyHex: Hex;
  fingerprint: Hex;
  createdAt: string;
  kdf: {
    algorithm: "Argon2id";
    saltHex: Hex;
    t: number;
    m: number;
    p: number;
  };
  cipher: {
    algorithm: "AES-256-GCM";
    ivHex: Hex;
    ciphertextHex: Hex;
  };
}

function randomBytes(len: number): Uint8Array {
  const out = new Uint8Array(len);
  globalThis.crypto.getRandomValues(out);
  return out;
}

function buildBackupAad(header: Omit<EncryptedRecoveryBackupV1, "cipher"> & { ivHex: Hex }): Uint8Array {
  const canonical = JSON.stringify({
    format: header.format,
    version: header.version,
    algorithm: header.algorithm,
    publicKeyHex: header.publicKeyHex.toLowerCase(),
    fingerprint: header.fingerprint.toLowerCase(),
    createdAt: header.createdAt,
    kdf: {
      algorithm: header.kdf.algorithm,
      saltHex: header.kdf.saltHex.toLowerCase(),
      t: header.kdf.t,
      m: header.kdf.m,
      p: header.kdf.p,
    },
    ivHex: header.ivHex.toLowerCase(),
  });
  return new TextEncoder().encode(canonical);
}

function assertStrongPassphrase(passphrase: string): void {
  if (typeof passphrase !== "string" || passphrase.trim().length < 12) {
    throw new Error(
      "Recovery passphrase must be at least 12 characters to protect post-quantum key material"
    );
  }
}

/**
 * Creates an authenticated AES-256-GCM + Argon2id encrypted recovery backup.
 * Never derives PQ keys from ECDSA wallet signatures; encrypts independent PQ seed + secretKey.
 */
export async function createEncryptedBackup(
  keyPair: QapitumPqKeyPair,
  passphrase: string,
  profile: Argon2Profile = "interactive"
): Promise<EncryptedRecoveryBackupV1> {
  assertStrongPassphrase(passphrase);
  const kdfSpec = ARGON2_PROFILES[profile];
  const salt = randomBytes(32);
  const iv = randomBytes(12);
  const saltHex = bytesToHex(salt);
  const ivHex = bytesToHex(iv);
  const createdAt = new Date().toISOString();

  const kdfMeta = {
    algorithm: "Argon2id" as const,
    saltHex,
    t: kdfSpec.t,
    m: kdfSpec.m,
    p: kdfSpec.p,
  };

  const aad = buildBackupAad({
    format: "qapitum-pq-backup-v1",
    version: 1,
    algorithm: keyPair.algorithm,
    publicKeyHex: keyPair.publicKeyHex,
    fingerprint: keyPair.fingerprint,
    createdAt,
    kdf: kdfMeta,
    ivHex,
  });

  const derivedKey = await argon2idAsync(passphrase, salt, {
    t: kdfSpec.t,
    m: kdfSpec.m,
    p: kdfSpec.p,
    dkLen: 32,
  });

  // Plaintext binary layout: [seed (32B) || secretKey (2560B or 4032B)]
  const plaintext = new Uint8Array(keyPair.seed.length + keyPair.secretKey.length);
  plaintext.set(keyPair.seed, 0);
  plaintext.set(keyPair.secretKey, keyPair.seed.length);

  try {
    const aes = gcm(derivedKey, iv, aad);
    const ciphertext = aes.encrypt(plaintext);
    return {
      format: "qapitum-pq-backup-v1",
      version: 1,
      algorithm: keyPair.algorithm,
      publicKeyHex: keyPair.publicKeyHex,
      fingerprint: keyPair.fingerprint,
      createdAt,
      kdf: kdfMeta,
      cipher: {
        algorithm: "AES-256-GCM",
        ivHex,
        ciphertextHex: bytesToHex(ciphertext),
      },
    };
  } finally {
    zeroizeBytes(derivedKey);
    zeroizeBytes(plaintext);
  }
}

/**
 * Restores and cryptographically verifies an encrypted Qapitum recovery backup.
 * Verifies GCM authentication tag over metadata AAD, KeyGen(seed) consistency,
 * getPublicKey(secretKey) consistency, and live sign/verify round-trip.
 */
export async function restoreEncryptedBackup(
  backup: EncryptedRecoveryBackupV1,
  passphrase: string
): Promise<QapitumPqKeyPair> {
  if (
    !backup ||
    backup.format !== "qapitum-pq-backup-v1" ||
    backup.version !== 1 ||
    backup.kdf?.algorithm !== "Argon2id" ||
    backup.cipher?.algorithm !== "AES-256-GCM"
  ) {
    throw new Error("Unsupported or malformed Qapitum backup envelope");
  }

  const spec = ML_DSA_SPECS[backup.algorithm];
  if (!spec) {
    throw new Error(`Unsupported backup algorithm: ${String(backup.algorithm)}`);
  }

  if (
    !Number.isInteger(backup.kdf.t) ||
    backup.kdf.t < 1 ||
    backup.kdf.t > 16 ||
    !Number.isInteger(backup.kdf.m) ||
    backup.kdf.m < 512 ||
    backup.kdf.m > 262144 ||
    !Number.isInteger(backup.kdf.p) ||
    backup.kdf.p < 1 ||
    backup.kdf.p > 4
  ) {
    throw new Error("Backup KDF parameters out of safe bounds");
  }

  const salt = hexToBytes(backup.kdf.saltHex);
  const iv = hexToBytes(backup.cipher.ivHex);
  const ciphertext = hexToBytes(backup.cipher.ciphertextHex);
  if (salt.length !== 32 || iv.length !== 12) {
    throw new Error("Invalid salt or IV length in backup envelope");
  }

  const aad = buildBackupAad({
    format: backup.format,
    version: backup.version,
    algorithm: backup.algorithm,
    publicKeyHex: backup.publicKeyHex,
    fingerprint: backup.fingerprint,
    createdAt: backup.createdAt,
    kdf: backup.kdf,
    ivHex: backup.cipher.ivHex,
  });

  const derivedKey = await argon2idAsync(passphrase, salt, {
    t: backup.kdf.t,
    m: backup.kdf.m,
    p: backup.kdf.p,
    dkLen: 32,
  });

  let plaintext: Uint8Array;
  try {
    const aes = gcm(derivedKey, iv, aad);
    plaintext = aes.decrypt(ciphertext);
  } catch {
    zeroizeBytes(derivedKey);
    throw new Error("Backup decryption failed: incorrect passphrase or tampered backup");
  } finally {
    zeroizeBytes(derivedKey);
  }

  try {
    if (plaintext.length !== spec.seedBytes + spec.secretKeyBytes) {
      throw new Error("Decrypted payload length mismatch");
    }
    const seed = plaintext.slice(0, spec.seedBytes);
    const storedSk = plaintext.slice(spec.seedBytes);

    const regenerated = generatePqKeyPair(backup.algorithm, seed);
    const impl = backup.algorithm === "ML-DSA-44" ? ml_dsa44 : ml_dsa65;
    const skPub = impl.getPublicKey(storedSk);

    if (
      regenerated.publicKeyHex.toLowerCase() !== backup.publicKeyHex.toLowerCase() ||
      regenerated.fingerprint.toLowerCase() !== backup.fingerprint.toLowerCase() ||
      bytesToHex(skPub).toLowerCase() !== backup.publicKeyHex.toLowerCase() ||
      bytesToHex(regenerated.secretKey) !== bytesToHex(storedSk)
    ) {
      throw new Error("Restored key material failed public-key or seed consistency check");
    }

    // Explicit sign-and-verify restore health check
    const probe = new TextEncoder().encode("qapitum-restore-self-check-v1");
    const sig = signPqMessage(probe, regenerated.secretKey, backup.algorithm);
    if (!verifyPqSignature(sig, probe, regenerated.publicKey, backup.algorithm)) {
      throw new Error("Restored key material failed signature verification self-test");
    }

    return regenerated;
  } finally {
    zeroizeBytes(plaintext);
  }
}

/**
 * Ephemeral NIST FIPS 203 ML-KEM-768 keypair for authenticated device-to-device key transfer.
 * ML-KEM is strictly a key-encapsulation mechanism, never used as a vault signature scheme.
 */
export interface DeviceTransferKeyPair {
  algorithm: "ML-KEM-768";
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  publicKeyHex: Hex;
}

export function generateDeviceTransferKemKeyPair(
  deterministicSeed64?: Uint8Array
): DeviceTransferKeyPair {
  const seed = deterministicSeed64
    ? new Uint8Array(deterministicSeed64)
    : randomBytes(ML_KEM_768_SPECS.seedBytes);
  if (seed.length !== ML_KEM_768_SPECS.seedBytes) {
    throw new Error("ML-KEM-768 seed must be 64 bytes");
  }
  const { publicKey, secretKey } = ml_kem768.keygen(seed);
  zeroizeBytes(seed);
  return {
    algorithm: "ML-KEM-768",
    publicKey,
    secretKey,
    publicKeyHex: bytesToHex(publicKey),
  };
}

export interface AuthenticatedKemTransferEnvelope {
  format: "qapitum-mlkem768-transfer-v1";
  kemAlgorithm: "ML-KEM-768";
  signerAlgorithm: PqAlgorithm;
  senderPublicKeyHex: Hex;
  recipientKemPublicKeyHex: Hex;
  kemCipherTextHex: Hex;
  hkdfSaltHex: Hex;
  aesIvHex: Hex;
  encryptedPayloadHex: Hex;
  senderSignatureHex: Hex;
}

function buildTransferTranscript(params: {
  senderPublicKeyHex: Hex;
  recipientKemPublicKeyHex: Hex;
  kemCipherTextHex: Hex;
  hkdfSaltHex: Hex;
  aesIvHex: Hex;
  encryptedPayloadHex: Hex;
}): Uint8Array {
  return new TextEncoder().encode(
    [
      "qapitum-mlkem768-transfer-v1",
      params.senderPublicKeyHex.toLowerCase(),
      params.recipientKemPublicKeyHex.toLowerCase(),
      params.kemCipherTextHex.toLowerCase(),
      params.hkdfSaltHex.toLowerCase(),
      params.aesIvHex.toLowerCase(),
      params.encryptedPayloadHex.toLowerCase(),
    ].join("|")
  );
}

/**
 * Encapsulates a Qapitum signing keypair to an authorized target device's ML-KEM-768 public key,
 * authenticating the entire KEM + AES-256-GCM transcript with the sender's ML-DSA signature.
 */
export function createDeviceTransferEnvelope(
  senderSigningKeys: QapitumPqKeyPair,
  recipientKemPublicKey: Uint8Array | Hex
): AuthenticatedKemTransferEnvelope {
  const recipientPk =
    typeof recipientKemPublicKey === "string"
      ? hexToBytes(recipientKemPublicKey)
      : recipientKemPublicKey;

  if (recipientPk.length !== ML_KEM_768_SPECS.publicKeyBytes) {
    throw new Error(
      `ML-KEM-768 public key must be ${ML_KEM_768_SPECS.publicKeyBytes} bytes`
    );
  }

  const { cipherText, sharedSecret } = ml_kem768.encapsulate(recipientPk);
  const hkdfSalt = randomBytes(32);
  const aesIv = randomBytes(12);
  const info = new TextEncoder().encode("qapitum-mlkem768-aes256gcm-v1");
  const aesKey = hkdf(sha256, sharedSecret, hkdfSalt, info, 32);

  const plaintext = new Uint8Array(1 + senderSigningKeys.seed.length);
  plaintext[0] = senderSigningKeys.algorithm === "ML-DSA-44" ? 1 : 2;
  plaintext.set(senderSigningKeys.seed, 1);

  try {
    const aad = keccak256(bytesToHex(recipientPk));
    const encryptedPayload = gcm(aesKey, aesIv, hexToBytes(aad)).encrypt(plaintext);

    const kemCipherTextHex = bytesToHex(cipherText);
    const hkdfSaltHex = bytesToHex(hkdfSalt);
    const aesIvHex = bytesToHex(aesIv);
    const encryptedPayloadHex = bytesToHex(encryptedPayload);
    const recipientKemPublicKeyHex = bytesToHex(recipientPk);

    const transcript = buildTransferTranscript({
      senderPublicKeyHex: senderSigningKeys.publicKeyHex,
      recipientKemPublicKeyHex,
      kemCipherTextHex,
      hkdfSaltHex,
      aesIvHex,
      encryptedPayloadHex,
    });

    const sig = signPqMessage(
      transcript,
      senderSigningKeys.secretKey,
      senderSigningKeys.algorithm
    );

    return {
      format: "qapitum-mlkem768-transfer-v1",
      kemAlgorithm: "ML-KEM-768",
      signerAlgorithm: senderSigningKeys.algorithm,
      senderPublicKeyHex: senderSigningKeys.publicKeyHex,
      recipientKemPublicKeyHex,
      kemCipherTextHex,
      hkdfSaltHex,
      aesIvHex,
      encryptedPayloadHex,
      senderSignatureHex: bytesToHex(sig),
    };
  } finally {
    zeroizeBytes(sharedSecret);
    zeroizeBytes(aesKey);
    zeroizeBytes(plaintext);
  }
}

/**
 * Verifies the sender's ML-DSA signature over the transfer envelope BEFORE decapsulating
 * with ML-KEM-768 and restoring the signing keypair on the receiving device.
 */
export function openDeviceTransferEnvelope(
  envelope: AuthenticatedKemTransferEnvelope,
  recipientKemKeys: DeviceTransferKeyPair,
  expectedSenderFingerprint?: Hex
): QapitumPqKeyPair {
  if (
    envelope.format !== "qapitum-mlkem768-transfer-v1" ||
    envelope.kemAlgorithm !== "ML-KEM-768"
  ) {
    throw new Error("Invalid ML-KEM-768 transfer envelope format");
  }

  if (
    envelope.recipientKemPublicKeyHex.toLowerCase() !==
    recipientKemKeys.publicKeyHex.toLowerCase()
  ) {
    throw new Error("Transfer envelope is bound to a different recipient ML-KEM-768 key");
  }

  const senderPkBytes = hexToBytes(envelope.senderPublicKeyHex);
  if (
    expectedSenderFingerprint &&
    keccak256(senderPkBytes).toLowerCase() !== expectedSenderFingerprint.toLowerCase()
  ) {
    throw new Error("Sender public key fingerprint mismatch");
  }

  const transcript = buildTransferTranscript({
    senderPublicKeyHex: envelope.senderPublicKeyHex,
    recipientKemPublicKeyHex: envelope.recipientKemPublicKeyHex,
    kemCipherTextHex: envelope.kemCipherTextHex,
    hkdfSaltHex: envelope.hkdfSaltHex,
    aesIvHex: envelope.aesIvHex,
    encryptedPayloadHex: envelope.encryptedPayloadHex,
  });

  if (
    !verifyPqSignature(
      envelope.senderSignatureHex,
      transcript,
      senderPkBytes,
      envelope.signerAlgorithm
    )
  ) {
    throw new Error("Authenticated ML-KEM transfer rejected: invalid sender ML-DSA signature");
  }

  const cipherText = hexToBytes(envelope.kemCipherTextHex);
  if (cipherText.length !== ML_KEM_768_SPECS.cipherTextBytes) {
    throw new Error("Invalid ML-KEM-768 ciphertext length");
  }

  const sharedSecret = ml_kem768.decapsulate(cipherText, recipientKemKeys.secretKey);
  const info = new TextEncoder().encode("qapitum-mlkem768-aes256gcm-v1");
  const aesKey = hkdf(
    sha256,
    sharedSecret,
    hexToBytes(envelope.hkdfSaltHex),
    info,
    32
  );

  try {
    const aad = keccak256(recipientKemKeys.publicKeyHex);
    const plaintext = gcm(
      aesKey,
      hexToBytes(envelope.aesIvHex),
      hexToBytes(aad)
    ).decrypt(hexToBytes(envelope.encryptedPayloadHex));

    try {
      const algCode = plaintext[0];
      const alg: PqAlgorithm = algCode === 1 ? "ML-DSA-44" : "ML-DSA-65";
      if (alg !== envelope.signerAlgorithm) {
        throw new Error("Decrypted algorithm code mismatch");
      }
      const seed = plaintext.slice(1);
      const restored = generatePqKeyPair(alg, seed);
      if (
        restored.publicKeyHex.toLowerCase() !==
        envelope.senderPublicKeyHex.toLowerCase()
      ) {
        throw new Error("Restored signing key does not match sender public key");
      }
      return restored;
    } finally {
      zeroizeBytes(plaintext);
    }
  } finally {
    zeroizeBytes(sharedSecret);
    zeroizeBytes(aesKey);
  }
}
