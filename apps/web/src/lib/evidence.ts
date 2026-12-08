// Must stay in sync with docs/benchmarks/gas-and-crypto-benchmarks.json (solc 0.8.28, Cancun EVM).

export const EIP170_RUNTIME_LIMIT_BYTES = 24_576;

export const MLDSA44_SIZES = {
  publicKeyBytes: 1_312,
  pkBlobBytes: 20_545,
  signatureBytes: 2_420,
  payloadBytes: 320
} as const;

export interface MeasuredContract {
  name: string;
  detail: string;
  runtimeBytes: number;
  deployGas: number;
  role: string;
}

export const MEASURED_CONTRACTS: MeasuredContract[] = [
  {
    name: "MLDSA44Verifier",
    detail: "Fireblocks Labs, pinned cca262b5",
    runtimeBytes: 24_032,
    deployGas: 5_175_028,
    role: "Onchain ML-DSA-44 lattice signature verification in NTT form"
  },
  {
    name: "KeccakF1600 helper",
    detail: "Sponge permutation table",
    runtimeBytes: 21_622,
    deployGas: 4_716_360,
    role: "Keccak permutation used by the verifier"
  },
  {
    name: "QapitumVaultFactory",
    detail: "Singleton",
    runtimeBytes: 15_158,
    deployGas: 3_309_991,
    role: "CREATE2 personal vault deployer with ML-DSA-44 proof of possession"
  },
  {
    name: "QapitumVault",
    detail: "One per depositor",
    runtimeBytes: 9_643,
    deployGas: 4_142_437,
    role: "Non-upgradeable personal vault, no admin or ECDSA withdrawal bypass"
  },
  {
    name: "MorphoAdapter",
    detail: "Stateless",
    runtimeBytes: 3_432,
    deployGas: 820_523,
    role: "ERC-4626 VaultV2 router with residual sweep guard"
  },
  {
    name: "PQVerifierAdapter",
    detail: "Stateless",
    runtimeBytes: 1_979,
    deployGas: 487_056,
    role: "Canonical pkBlob check and EXTCODEHASH pin"
  }
];

export interface MeasuredOperation {
  name: string;
  call: string;
  detail: string;
  gas: number;
}

export const MEASURED_OPERATIONS: MeasuredOperation[] = [
  { name: "Publish public key", call: "deployPkBlob", detail: "20,545 B pkBlob, once per key", gas: 5_002_809 },
  { name: "Create personal vault", call: "createVault", detail: "Includes ML-DSA-44 proof of possession, once", gas: 4_142_437 },
  { name: "Rotate signing key", call: "rotatePqKey", detail: "Signed by the current key", gas: 1_962_296 },
  { name: "Post-quantum exit", call: "withdrawAssets", detail: "Full onchain lattice verify and redeem", gas: 1_570_637 },
  { name: "Supply USDG", call: "deposit", detail: "Exact ERC-20 allowance", gas: 218_916 }
];

export function formatInt(value: number): string {
  return value.toLocaleString("en-US");
}
