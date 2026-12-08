import { defineChain, type Address, type Chain } from "viem";

/**
 * Qapitum Design System Palette (Liquid Glass / Iridescent Chrome)
 */
export const QAPITUM_PALETTE = {
  obsidian: "#050505",
  graphite: "#171A23",
  titanium: "#A3AEC9",
  spectralBlue: "#5D85C5",
  champagneAmber: "#E4BB7F",
  porcelain: "#F4F4F6",
} as const;

export type QapitumEnvironment = "demo" | "local" | "testnet" | "mainnet";

/**
 * Local Anvil EVM Chain (Chain ID 31337)
 */
export const localAnvilChain: Chain = defineChain({
  id: 31337,
  name: "Local EVM (Anvil)",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["http://127.0.0.1:8545"] },
  },
  testnet: true,
});

/**
 * Robinhood Chain Testnet (Verified Chain ID 46630)
 * Revalidated against https://docs.robinhood.com/chain/connecting/ and live eth_chainId
 */
export const robinhoodTestnetChain: Chain & {
  blockExplorers: { default: { name: string; url: string } };
} = defineChain({
  id: 46630,
  name: "Robinhood Chain Testnet",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.testnet.chain.robinhood.com"] },
  },
  blockExplorers: {
    default: {
      name: "Robinhood Testnet Explorer",
      url: "https://explorer.testnet.chain.robinhood.com",
    },
  },
  testnet: true,
});

/**
 * Robinhood Chain Mainnet (Verified Chain ID 4663)
 * Revalidated against https://docs.robinhood.com/chain/connecting/ and live eth_chainId
 */
export const robinhoodMainnetChain: Chain & {
  blockExplorers: { default: { name: string; url: string } };
} = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: ["https://rpc.mainnet.chain.robinhood.com"] },
  },
  blockExplorers: {
    default: {
      name: "Robinhood Blockscout",
      url: "https://robinhoodchain.blockscout.com",
    },
  },
});

export interface VerifiedExternalContracts {
  usdg: {
    address: Address;
    symbol: "USDG";
    name: string;
    decimals: 6;
    verified: boolean;
    explorerUrl: string;
  };
  weth: {
    address: Address;
    symbol: "WETH";
    decimals: 18;
    verified: boolean;
  };
  morphoCore: {
    address: Address;
    verified: boolean;
  };
  morphoUsdgVault: {
    address: Address;
    name: string;
    symbol: string;
    shareDecimals: 18;
    vaultVersion: "VaultV2";
    verified: boolean;
    permissionlessSmartContractAccess: boolean;
    explorerUrl: string;
    notes: string;
  };
}

/**
 * Independently verified external contracts on Robinhood Chain Mainnet (4663).
 * Revalidated against official docs (https://docs.robinhood.com/chain/contracts/),
 * Blockscout bytecode verification, Morpho GraphQL API, and direct RPC eth_call reads.
 */
export const ROBINHOOD_MAINNET_EXTERNAL: VerifiedExternalContracts = {
  usdg: {
    address: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
    symbol: "USDG",
    name: "Global Dollar",
    decimals: 6,
    verified: true,
    explorerUrl:
      "https://robinhoodchain.blockscout.com/token/0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
  },
  weth: {
    address: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
    symbol: "WETH",
    decimals: 18,
    verified: true,
  },
  morphoCore: {
    address: "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010",
    verified: true,
  },
  morphoUsdgVault: {
    address: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd",
    name: "Steakhouse USDG",
    symbol: "steakUSDG",
    shareDecimals: 18,
    vaultVersion: "VaultV2",
    verified: true,
    permissionlessSmartContractAccess: true,
    explorerUrl:
      "https://robinhoodchain.blockscout.com/address/0xBeEff033F34C046626B8D0A041844C5d1A5409dd",
    notes:
      "Morpho VaultV2 returns 0 for maxDeposit/maxMint/maxWithdraw/maxRedeem by specification; receiveSharesGate, sendSharesGate, receiveAssetsGate, and sendAssetsGate are all verified 0x0 (permissionless).",
  },
};

export interface ReleaseGateStatus {
  environment: QapitumEnvironment;
  contractsDeployedAndVerified: boolean;
  independentSecurityAuditComplete: boolean;
  cryptographicReviewComplete: boolean;
  externalIntegrationVerified: boolean;
  legalReviewComplete: boolean;
  explicitReleaseApproval: boolean;
  financialWritesPermitted: boolean;
  reasonIfBlocked: string | null;
}

/**
 * Enforces mandatory release gates across configuration, SDK, and UI.
 * Mainnet financial writes are strictly disabled until all release gates pass.
 */
export function evaluateReleaseGates(params: {
  environment: QapitumEnvironment;
  factoryAddress?: string | null;
  verifierAddress?: string | null;
  enableMainnetWritesEnv?: boolean;
}): ReleaseGateStatus {
  const { environment, factoryAddress, verifierAddress } = params;
  const hasContracts = Boolean(
    factoryAddress &&
      /^0x[0-9a-fA-F]{40}$/.test(factoryAddress) &&
      verifierAddress &&
      /^0x[0-9a-fA-F]{40}$/.test(verifierAddress)
  );

  if (environment === "demo") {
    return {
      environment,
      contractsDeployedAndVerified: false,
      independentSecurityAuditComplete: false,
      cryptographicReviewComplete: false,
      externalIntegrationVerified: true,
      legalReviewComplete: false,
      explicitReleaseApproval: false,
      financialWritesPermitted: false,
      reasonIfBlocked:
        "Demo mode uses isolated illustrative balances and never broadcasts real transactions.",
    };
  }

  if (environment === "mainnet") {
    // Hard security gate: Fireblocks MLDSA44Verifier and Qapitum contracts have not yet completed an independent audit.
    return {
      environment,
      contractsDeployedAndVerified: hasContracts,
      independentSecurityAuditComplete: false,
      cryptographicReviewComplete: false,
      externalIntegrationVerified: true,
      legalReviewComplete: false,
      explicitReleaseApproval: false,
      financialWritesPermitted: false,
      reasonIfBlocked:
        "Mainnet financial deposits and vault deployments are locked in read-only mode pending independent smart-contract and post-quantum cryptographic audits.",
    };
  }

  // Local or Testnet
  if (!hasContracts) {
    return {
      environment,
      contractsDeployedAndVerified: false,
      independentSecurityAuditComplete: false,
      cryptographicReviewComplete: false,
      externalIntegrationVerified: environment === "local",
      legalReviewComplete: false,
      explicitReleaseApproval: false,
      financialWritesPermitted: false,
      reasonIfBlocked: `Qapitum contracts are not yet configured for ${environment}. Deploy contracts and populate deployment addresses first.`,
    };
  }

  return {
    environment,
    contractsDeployedAndVerified: true,
    independentSecurityAuditComplete: false,
    cryptographicReviewComplete: false,
    externalIntegrationVerified: true,
    legalReviewComplete: false,
    explicitReleaseApproval: false,
    financialWritesPermitted: true,
    reasonIfBlocked: null,
  };
}

export const QAPITUM_FEE_POLICY = {
  proposedYieldFeeBps: 1000, // 10% of positive realized yield
  principalFeeBps: 0, // 0% on principal
  maxAllowedFeeBps: 1000, // Immutable cap in MVP contracts
  defaultInitialVaultFeeBps: 0, // Disabled until explicitly configured at vault deployment
  basisPointsDenominator: 10000,
} as const;

export const QAPITUM_UPSTREAM_PINS = {
  fireblocksMldsaVerifier: {
    repository: "https://github.com/fireblocks-labs/evm-ml-dsa-verifier",
    commit: "cca262b537a5ac2ee55efb427e5c61de0308e566",
    license: "MIT",
    auditStatus: "Unaudited research code (320 upstream tests + Z3/Lean arithmetic proofs)",
    f1600HelperCodehash:
      "0x4afb4435879cdf8e50474c7aab2bc3a679caed432550ad6dba64f509309a817b" as const,
    pkBlobSizeBytes: 20545,
    publicKeySizeBytes: 1312,
    signatureSizeBytes: 2420,
  },
  noblePostQuantum: {
    repository: "https://github.com/paulmillr/noble-post-quantum",
    version: "0.7.1",
    license: "MIT",
  },
} as const;
