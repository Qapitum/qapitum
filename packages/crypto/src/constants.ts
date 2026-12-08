import { stringToHex, type Hex } from "viem";

export type PqAlgorithm = "ML-DSA-44" | "ML-DSA-65";

export const PQ_ALGORITHM_ID: Record<PqAlgorithm, number> = {
  "ML-DSA-44": 1,
  "ML-DSA-65": 2,
} as const;

export const ML_DSA_SPECS = {
  "ML-DSA-44": {
    nistSecurityCategory: 2,
    seedBytes: 32,
    publicKeyBytes: 1312,
    secretKeyBytes: 2560,
    signatureBytes: 2420,
    evmOnchainVerifierSupported: true,
    pkBlobBytes: 20545,
  },
  "ML-DSA-65": {
    nistSecurityCategory: 3,
    seedBytes: 32,
    publicKeyBytes: 1952,
    secretKeyBytes: 4032,
    signatureBytes: 3309,
    evmOnchainVerifierSupported: false,
    pkBlobBytes: null,
  },
} as const;

export const ML_KEM_768_SPECS = {
  algorithm: "ML-KEM-768",
  fipsStandard: "FIPS 203",
  seedBytes: 64,
  publicKeyBytes: 1184,
  secretKeyBytes: 2400,
  cipherTextBytes: 1088,
  sharedSecretBytes: 32,
} as const;

/**
 * FIPS 204 ML-DSA-44 lattice parameters used for offline public-key expansion
 * and non-degeneracy validation (matching Fireblocks Labs MLDSA44Verifier).
 */
export const MLDSA44_LATTICE = {
  Q: 8_380_417,
  N: 256,
  D: 13,
  K: 4,
  L: 4,
  TAU: 39,
  GAMMA1: 1 << 17, // 131,072
  GAMMA2: (8_380_417 - 1) / 88, // 95,232
  BETA: 78,
  OMEGA: 80,
  ZETA: 1753,
  PK_PAYLOAD_BYTES: 20_544,
  PK_BLOB_BYTES: 20_545,
  MIN_NON_DEGENERATE_LARGE_COEFFS: 512, // >= 50% of 1,024 coefficients must satisfy |centredLift(v)| > GAMMA2
} as const;

export const F1600_HELPER_CODEHASH: Hex =
  "0x4afb4435879cdf8e50474c7aab2bc3a679caed432550ad6dba64f509309a817b";

/**
 * 32-byte canonical domain tag for Qapitum v1 ML-DSA-44 authorization messages:
 * ASCII "QAPITUM_PQ_AUTH_V1_MLDSA44" (26 bytes) + 5 zero bytes + 0x01 version byte.
 */
export const QAPITUM_AUTH_DOMAIN_V1: Hex = (() => {
  const prefix = stringToHex("QAPITUM_PQ_AUTH_V1_MLDSA44"); // 0x + 52 hex chars (26 bytes)
  return `${prefix}000000000001` as Hex;
})();

export const CANONICAL_AUTH_MESSAGE_BYTES = 320;

export enum QapitumAuthAction {
  WITHDRAW_ASSETS = 1,
  REDEEM_SHARES = 2,
  ROTATE_PQ_KEY = 3,
  ENROLL_VAULT = 4,
}
