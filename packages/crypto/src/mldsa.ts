import { shake256 } from "@noble/hashes/sha3.js";
import { ml_dsa44, ml_dsa65 } from "@noble/post-quantum/ml-dsa.js";
import { bytesToHex, hexToBytes, keccak256, type Hex } from "viem";
import { ML_DSA_SPECS, type PqAlgorithm } from "./constants.js";
import {
  encodeCanonicalAuthorization,
  type CanonicalAuthorizationInput,
} from "./encoding.js";
import { validateMlDsa44PublicKey } from "./pkblob.js";

export interface QapitumPqKeyPair {
  algorithm: PqAlgorithm;
  seed: Uint8Array;
  publicKey: Uint8Array;
  secretKey: Uint8Array;
  publicKeyHex: Hex;
  fingerprint: Hex;
  trHex: Hex;
}

function getPlatformRandomBytes(length: number): Uint8Array {
  if (
    typeof globalThis.crypto === "undefined" ||
    typeof globalThis.crypto.getRandomValues !== "function"
  ) {
    throw new Error("Platform CSPRNG (crypto.getRandomValues) is unavailable");
  }
  const buf = new Uint8Array(length);
  globalThis.crypto.getRandomValues(buf);
  return buf;
}

/**
 * Overwrites sensitive secret buffers in place to minimize secret lifetime in memory.
 */
export function zeroizeBytes(buf: Uint8Array): void {
  buf.fill(0);
}

/**
 * Generates a standardized NIST FIPS 204 ML-DSA keypair locally.
 * Defaults to ML-DSA-44 for compatibility with the onchain MLDSA44Verifier.
 * Also supports ML-DSA-65 for parameter benchmarking and research evaluation.
 */
export function generatePqKeyPair(
  algorithm: PqAlgorithm = "ML-DSA-44",
  deterministicSeed?: Uint8Array
): QapitumPqKeyPair {
  const spec = ML_DSA_SPECS[algorithm];
  if (!spec) {
    throw new Error(`Unsupported post-quantum signature algorithm: ${String(algorithm)}`);
  }

  const seed = deterministicSeed
    ? new Uint8Array(deterministicSeed)
    : getPlatformRandomBytes(spec.seedBytes);

  if (seed.length !== spec.seedBytes) {
    throw new Error(
      `${algorithm} seed must be exactly ${spec.seedBytes} bytes, got ${seed.length}`
    );
  }

  const impl = algorithm === "ML-DSA-44" ? ml_dsa44 : ml_dsa65;
  const { publicKey, secretKey } = impl.keygen(seed);

  if (algorithm === "ML-DSA-44") {
    const check = validateMlDsa44PublicKey(publicKey, seed);
    if (!check.valid) {
      throw new Error(check.reason ?? "Generated ML-DSA-44 key failed integrity check");
    }
  }

  const tr = shake256(publicKey, { dkLen: 64 });

  return {
    algorithm,
    seed,
    publicKey,
    secretKey,
    publicKeyHex: bytesToHex(publicKey),
    fingerprint: keccak256(publicKey),
    trHex: bytesToHex(tr),
  };
}

/**
 * Signs raw message bytes using pure FIPS 204 ML-DSA with an empty context string (ctx = ""),
 * matching Fireblocks Labs IMLDSAVerifier external interface (M' = 0x00 || 0x00 || M).
 */
export function signPqMessage(
  message: Uint8Array,
  secretKey: Uint8Array,
  algorithm: PqAlgorithm = "ML-DSA-44"
): Uint8Array {
  const spec = ML_DSA_SPECS[algorithm];
  if (!spec) {
    throw new Error(`Unsupported post-quantum signature algorithm: ${String(algorithm)}`);
  }
  if (secretKey.length !== spec.secretKeyBytes) {
    throw new Error(
      `${algorithm} secret key must be ${spec.secretKeyBytes} bytes, got ${secretKey.length}`
    );
  }

  const impl = algorithm === "ML-DSA-44" ? ml_dsa44 : ml_dsa65;
  const signature = impl.sign(message, secretKey);
  if (signature.length !== spec.signatureBytes) {
    throw new Error(
      `Unexpected ${algorithm} signature length: ${signature.length}`
    );
  }
  return signature;
}

/**
 * Verifies a pure FIPS 204 ML-DSA signature (empty context) locally.
 * Rejects malformed keys, malformed signatures, and mismatched parameter sets cleanly.
 */
export function verifyPqSignature(
  signature: Uint8Array | Hex,
  message: Uint8Array | Hex,
  publicKey: Uint8Array | Hex,
  algorithm: PqAlgorithm = "ML-DSA-44"
): boolean {
  const spec = ML_DSA_SPECS[algorithm];
  if (!spec) return false;

  let sigBytes: Uint8Array;
  let msgBytes: Uint8Array;
  let pkBytes: Uint8Array;
  try {
    sigBytes = typeof signature === "string" ? hexToBytes(signature) : signature;
    msgBytes = typeof message === "string" ? hexToBytes(message) : message;
    pkBytes = typeof publicKey === "string" ? hexToBytes(publicKey) : publicKey;
  } catch {
    return false;
  }

  if (
    sigBytes.length !== spec.signatureBytes ||
    pkBytes.length !== spec.publicKeyBytes
  ) {
    return false;
  }

  if (algorithm === "ML-DSA-44") {
    const pkCheck = validateMlDsa44PublicKey(pkBytes);
    if (!pkCheck.valid) return false;
  }

  try {
    const impl = algorithm === "ML-DSA-44" ? ml_dsa44 : ml_dsa65;
    return impl.verify(sigBytes, msgBytes, pkBytes);
  } catch {
    return false;
  }
}

export interface SignedCanonicalAuthorization {
  message: Uint8Array;
  messageHex: Hex;
  messageDigest: Hex;
  signature: Uint8Array;
  signatureHex: Hex;
  algorithm: "ML-DSA-44";
}

/**
 * Encodes a vault operation into Qapitum's canonical 320-byte binary format
 * and produces a 2,420-byte ML-DSA-44 signature ready for onchain verification.
 */
export function signVaultAuthorization(
  input: CanonicalAuthorizationInput,
  secretKey: Uint8Array
): SignedCanonicalAuthorization {
  const message = encodeCanonicalAuthorization(input);
  const signature = signPqMessage(message, secretKey, "ML-DSA-44");
  const messageHex = bytesToHex(message);
  return {
    message,
    messageHex,
    messageDigest: keccak256(messageHex),
    signature,
    signatureHex: bytesToHex(signature),
    algorithm: "ML-DSA-44",
  };
}
