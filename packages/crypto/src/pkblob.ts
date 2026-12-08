import { shake128, shake256 } from "@noble/hashes/sha3.js";
import { ml_dsa44 } from "@noble/post-quantum/ml-dsa.js";
import { bytesToHex, hexToBytes, keccak256, type Hex } from "viem";
import { MLDSA44_LATTICE, ML_DSA_SPECS } from "./constants.js";

const { Q, N, D, K, L, GAMMA2, ZETA, PK_BLOB_BYTES, MIN_NON_DEGENERATE_LARGE_COEFFS } =
  MLDSA44_LATTICE;

function modPow(base: bigint, exp: bigint, mod: bigint): number {
  let result = 1n;
  let b = ((base % mod) + mod) % mod;
  let e = exp;
  while (e > 0n) {
    if ((e & 1n) === 1n) {
      result = (result * b) % mod;
    }
    e >>= 1n;
    b = (b * b) % mod;
  }
  return Number(result);
}

function bitReverse8(x: number): number {
  let out = 0;
  for (let i = 0; i < 8; i++) {
    out = (out << 1) | ((x >> i) & 1);
  }
  return out;
}

/**
 * Precomputed FIPS 204 Algorithm 41 NTT twiddle table: ZETAS[i] = 1753^brv8(i) mod q.
 */
const ZETAS: readonly number[] = Array.from({ length: 256 }, (_, i) =>
  modPow(BigInt(ZETA), BigInt(bitReverse8(i)), BigInt(Q))
);

/**
 * FIPS 204 Algorithm 41 forward NTT in standard coefficient order.
 * Bit-identical to Fireblocks Labs prepare/mldsa_min.py:ntt().
 */
export function nttForward(poly: readonly number[]): number[] {
  if (poly.length !== N) {
    throw new Error(`NTT expects ${N} coefficients, got ${poly.length}`);
  }
  const w = Array.from(poly);
  let m = 0;
  let length = 128;
  const qBig = BigInt(Q);

  while (length >= 1) {
    let start = 0;
    while (start < N) {
      m += 1;
      const z = BigInt(ZETAS[m]!);
      for (let j = start; j < start + length; j++) {
        const t = Number((z * BigInt(w[j + length]!)) % qBig);
        let diff = w[j]! - t;
        if (diff < 0) diff += Q;
        let sum = w[j]! + t;
        if (sum >= Q) sum -= Q;
        w[j + length] = diff;
        w[j] = sum;
      }
      start += 2 * length;
    }
    length = Math.floor(length / 2);
  }
  return w;
}

/**
 * FIPS 204 Algorithm 30: rejection sampling in the NTT domain using SHAKE-128.
 */
function rejNttPoly(seed34: Uint8Array): number[] {
  let want = 3 * N + 96;
  while (true) {
    const buf = shake128(seed34, { dkLen: want });
    const out: number[] = [];
    let i = 0;
    while (i + 3 <= buf.length && out.length < N) {
      const v = buf[i]! | (buf[i + 1]! << 8) | ((buf[i + 2]! & 0x7f) << 16);
      i += 3;
      if (v < Q) {
        out.push(v);
      }
    }
    if (out.length === N) {
      return out;
    }
    want *= 2;
  }
}

/**
 * FIPS 204 Algorithm 32: ExpandA(rho) -> K x L matrix of NTT polynomials.
 */
export function expandMatrixA(rho: Uint8Array): number[][][] {
  if (rho.length !== 32) {
    throw new Error(`rho must be 32 bytes, got ${rho.length}`);
  }
  const matrix: number[][][] = [];
  for (let i = 0; i < K; i++) {
    const row: number[][] = [];
    for (let j = 0; j < L; j++) {
      const seed = new Uint8Array(34);
      seed.set(rho, 0);
      seed[32] = j;
      seed[33] = i;
      row.push(rejNttPoly(seed));
    }
    matrix.push(row);
  }
  return matrix;
}

/**
 * FIPS 204 Algorithm 23: pkDecode for ML-DSA-44 (1,312 bytes -> rho + 4x256 10-bit t1).
 * Enforces exact 1,312-byte length before decoding (SAFETY.md section 3.1 requirement 5).
 */
export function decodeMlDsa44PublicKey(publicKey: Uint8Array): {
  rho: Uint8Array;
  t1: number[][];
} {
  if (publicKey.length !== ML_DSA_SPECS["ML-DSA-44"].publicKeyBytes) {
    throw new Error(
      `ML-DSA-44 public key must be exactly 1312 bytes, got ${publicKey.length}`
    );
  }
  const rho = publicKey.slice(0, 32);
  const t1: number[][] = [];
  let off = 32;

  for (let r = 0; r < K; r++) {
    const row: number[] = [];
    // 256 x 10-bit coefficients = 2560 bits = 320 bytes; every 4 coeffs = 40 bits = 5 bytes little-endian
    for (let group = 0; group < 64; group++) {
      const b0 = publicKey[off]!;
      const b1 = publicKey[off + 1]!;
      const b2 = publicKey[off + 2]!;
      const b3 = publicKey[off + 3]!;
      const b4 = publicKey[off + 4]!;
      off += 5;

      row.push(b0 | ((b1 & 0x03) << 8));
      row.push((b1 >> 2) | ((b2 & 0x0f) << 6));
      row.push((b2 >> 4) | ((b3 & 0x3f) << 4));
      row.push((b3 >> 6) | (b4 << 2));
    }
    t1.push(row);
  }
  return { rho, t1 };
}

/**
 * Computes the signed representative lift(v) = (v * 2^13) mod+- q for a 10-bit t1 coefficient.
 * Used to detect key-free-forgeable degenerate keys such as t1 = 0 AND t1 = 1023 (2^13 * 1023 = q - 1 = -1 mod q).
 */
export function centredLiftT1(v: number): number {
  if (!Number.isInteger(v) || v < 0 || v >= 1024) {
    throw new Error(`t1 coefficient out of 10-bit range: ${v}`);
  }
  const t = (v * (1 << D)) % Q;
  return t > Math.floor(Q / 2) ? t - Q : t;
}

export interface PublicKeyValidationResult {
  valid: boolean;
  seedVerified: boolean;
  largeLiftCoefficients: number;
  trHex: Hex;
  fingerprint: Hex;
  reason?: string;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i]! ^ b[i]!;
  }
  return diff === 0;
}

/**
 * Validates an ML-DSA-44 public key against all registration criteria in Fireblocks SAFETY.md section 3.1:
 *   1. Exact 1,312-byte length check prior to hashing.
 *   2. Centred-lift non-degeneracy floor across all 1,024 t1 coefficients (rejects both t1=0 and t1=1023).
 *   3. Optional complete KeyGen-seed (xi) re-derivation check when the 32-byte seed is available locally.
 */
export function validateMlDsa44PublicKey(
  publicKey: Uint8Array,
  seedXi?: Uint8Array
): PublicKeyValidationResult {
  if (publicKey.length !== ML_DSA_SPECS["ML-DSA-44"].publicKeyBytes) {
    return {
      valid: false,
      seedVerified: false,
      largeLiftCoefficients: 0,
      trHex: "0x",
      fingerprint: "0x",
      reason: `Invalid ML-DSA-44 public key length: expected 1312 bytes, got ${publicKey.length}`,
    };
  }

  const { t1 } = decodeMlDsa44PublicKey(publicKey);
  let largeCount = 0;
  for (const row of t1) {
    for (const coeff of row) {
      if (Math.abs(centredLiftT1(coeff)) > GAMMA2) {
        largeCount += 1;
      }
    }
  }

  const tr = shake256(publicKey, { dkLen: 64 });
  const trHex = bytesToHex(tr);
  const fingerprint = keccak256(publicKey);

  if (largeCount < MIN_NON_DEGENERATE_LARGE_COEFFS) {
    return {
      valid: false,
      seedVerified: false,
      largeLiftCoefficients: largeCount,
      trHex,
      fingerprint,
      reason: `Degenerate ML-DSA-44 public key rejected by centred-lift criterion: only ${largeCount}/1024 coefficients exceed GAMMA2 (${GAMMA2})`,
    };
  }

  let seedVerified = false;
  if (seedXi !== undefined) {
    if (seedXi.length !== 32) {
      return {
        valid: false,
        seedVerified: false,
        largeLiftCoefficients: largeCount,
        trHex,
        fingerprint,
        reason: `KeyGen seed xi must be exactly 32 bytes, got ${seedXi.length}`,
      };
    }
    const derived = ml_dsa44.keygen(seedXi);
    if (!bytesEqual(derived.publicKey, publicKey)) {
      return {
        valid: false,
        seedVerified: false,
        largeLiftCoefficients: largeCount,
        trHex,
        fingerprint,
        reason: "Public key does not match deterministic FIPS 204 KeyGen(xi) output",
      };
    }
    seedVerified = true;
  }

  return {
    valid: true,
    seedVerified,
    largeLiftCoefficients: largeCount,
    trHex,
    fingerprint,
  };
}

/**
 * Packs 256 canonical field coefficients into 32 big-endian 256-bit EVM words
 * (8 coefficients per word, coefficient 8w+s at bit offset 32*s LSB-first).
 * Bit-identical to Fireblocks prepare/prepare.py:compact32().
 */
function compact32(coeffs: readonly number[]): Uint8Array {
  const out = new Uint8Array(1024);
  for (let w = 0; w < 32; w++) {
    let word = 0n;
    for (let s = 0; s < 8; s++) {
      const c = coeffs[8 * w + s]!;
      if (c < 0 || c >= Q) {
        throw new Error(`Non-canonical coefficient ${c} outside [0, ${Q})`);
      }
      word |= BigInt(c) << BigInt(32 * s);
    }
    let rem = word;
    const base = w * 32;
    for (let byteIdx = 31; byteIdx >= 0; byteIdx--) {
      out[base + byteIdx] = Number(rem & 0xffn);
      rem >>= 8n;
    }
  }
  return out;
}

export interface PreparedPkBlob {
  blob: Uint8Array;
  blobHex: Hex;
  codehash: Hex;
  trHex: Hex;
  publicKeyFingerprint: Hex;
  seedVerified: boolean;
}

/**
 * Deterministic client-side builder for the 20,545-byte onchain MLDSA44Verifier pkBlob.
 * Layout:
 *   [0..1)       0x00 (EIP-3541 prefix)
 *   [1..65)      tr = SHAKE256(pk, 64)
 *   [65..4161)   t1hat = NTT(2^13 * t1 mod q), 4 polynomials x 1,024 bytes
 *   [4161..20545) Ahat = ExpandA(rho) in NTT domain, 16 polynomials row-major x 1,024 bytes
 */
export function prepareMlDsa44PkBlob(
  publicKey: Uint8Array,
  seedXi?: Uint8Array
): PreparedPkBlob {
  const check = validateMlDsa44PublicKey(publicKey, seedXi);
  if (!check.valid) {
    throw new Error(check.reason ?? "Invalid ML-DSA-44 public key");
  }

  const { rho, t1 } = decodeMlDsa44PublicKey(publicKey);
  const aHat = expandMatrixA(rho);
  const t1Hat = t1.map((row) => nttForward(row.map((c) => (c * (1 << D)) % Q)));
  const tr = shake256(publicKey, { dkLen: 64 });

  const blob = new Uint8Array(PK_BLOB_BYTES);
  blob[0] = 0x00;
  blob.set(tr, 1);

  let offset = 65;
  for (let i = 0; i < K; i++) {
    blob.set(compact32(t1Hat[i]!), offset);
    offset += 1024;
  }
  for (let i = 0; i < K; i++) {
    for (let j = 0; j < L; j++) {
      blob.set(compact32(aHat[i]![j]!), offset);
      offset += 1024;
    }
  }

  const blobHex = bytesToHex(blob);
  return {
    blob,
    blobHex,
    codehash: keccak256(blobHex),
    trHex: check.trHex,
    publicKeyFingerprint: check.fingerprint,
    seedVerified: check.seedVerified,
  };
}

/**
 * Verifies byte-for-byte that a candidate 20,545-byte blob matches prepareMlDsa44PkBlob(publicKey),
 * has canonical (< q) coefficients, and comes from a non-degenerate 1,312-byte public key.
 */
export function verifyPkBlobMatchesPublicKey(
  publicKey: Uint8Array,
  candidateBlob: Uint8Array | Hex,
  seedXi?: Uint8Array
): { valid: boolean; expectedCodehash?: Hex; reason?: string } {
  const blobBytes =
    typeof candidateBlob === "string" ? hexToBytes(candidateBlob) : candidateBlob;

  if (blobBytes.length !== PK_BLOB_BYTES) {
    return {
      valid: false,
      reason: `pkBlob must be ${PK_BLOB_BYTES} bytes, got ${blobBytes.length}`,
    };
  }
  if (blobBytes[0] !== 0x00) {
    return {
      valid: false,
      reason: "pkBlob must start with 0x00 EIP-3541 prefix byte",
    };
  }

  let expected: PreparedPkBlob;
  try {
    expected = prepareMlDsa44PkBlob(publicKey, seedXi);
  } catch (err) {
    return {
      valid: false,
      reason: err instanceof Error ? err.message : "Public key validation failed",
    };
  }

  if (!bytesEqual(expected.blob, blobBytes)) {
    return {
      valid: false,
      reason: "Candidate pkBlob bytes do not match deterministic prepare(pk) output",
    };
  }

  return {
    valid: true,
    expectedCodehash: expected.codehash,
  };
}

/**
 * Builds EVM initcode that deploys raw runtime bytes verbatim as a data contract
 * (identical 14-byte pre-Shanghai compatible init stub used by Fireblocks DeployBase.sol).
 */
export function buildDataContractInitCode(runtimeBytes: Uint8Array): Hex {
  if (runtimeBytes.length === 0 || runtimeBytes.length >= 24_576) {
    throw new Error(
      `Data contract runtime length ${runtimeBytes.length} violates EIP-170 bounds`
    );
  }
  if (runtimeBytes[0] === 0xef) {
    throw new Error("Data contract runtime starts with 0xEF (forbidden by EIP-3541)");
  }
  const lenHi = (runtimeBytes.length >> 8) & 0xff;
  const lenLo = runtimeBytes.length & 0xff;
  // PUSH2 len; PUSH1 0x0e; PUSH1 0x00; CODECOPY; PUSH2 len; PUSH1 0x00; RETURN
  const stub = new Uint8Array([
    0x61,
    lenHi,
    lenLo,
    0x60,
    0x0e,
    0x60,
    0x00,
    0x39,
    0x61,
    lenHi,
    lenLo,
    0x60,
    0x00,
    0xf3,
  ]);
  const full = new Uint8Array(stub.length + runtimeBytes.length);
  full.set(stub, 0);
  full.set(runtimeBytes, stub.length);
  return bytesToHex(full);
}
