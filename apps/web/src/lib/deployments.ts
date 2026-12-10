import type { Address, Hex } from "viem";
import {
  ROBINHOOD_MAINNET_CONTRACTS,
  ROBINHOOD_MAINNET_EXTERNAL,
  evaluateReleaseGates,
  type ReleaseGateStatus,
} from "@qapitum/config";

export type SupportedQapitumChainId = 4663 | 46630 | 31337;

export interface ChainDeploymentConfig {
  chainId: SupportedQapitumChainId;
  chainLabel: string;
  shortLabel: string;
  environment: "mainnet" | "testnet" | "local";
  rpcUrl: string;
  explorerUrl: string | null;
  factoryAddress: Address | null;
  verifierAdapterAddress: Address | null;
  morphoAdapterAddress: Address | null;
  usdgAddress: Address | null;
  morphoVaultAddress: Address | null;
  releaseGates: ReleaseGateStatus;
  hasDeployedContracts: boolean;
}

const RUNTIME_OVERRIDE_STORAGE_KEY = "qapitum.runtimeDeploymentOverride.v2";

export interface RuntimeDeploymentOverride {
  rpcUrl?: string;
  factoryAddress?: Address;
  usdgAddress?: Address;
  morphoVaultAddress?: Address;
}

function normalizeOptionalAddress(raw: string | undefined | null): Address | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
    return trimmed as Address;
  }
  return null;
}

export function loadRuntimeDeploymentOverrides(): Partial<
  Record<SupportedQapitumChainId, RuntimeDeploymentOverride>
> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(RUNTIME_OVERRIDE_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Partial<Record<SupportedQapitumChainId, RuntimeDeploymentOverride>>;
  } catch {
    return {};
  }
}

export function saveRuntimeDeploymentOverride(
  chainId: SupportedQapitumChainId,
  override: RuntimeDeploymentOverride | null
): void {
  if (typeof window === "undefined") return;
  const current = loadRuntimeDeploymentOverrides();
  if (!override) {
    delete current[chainId];
  } else {
    current[chainId] = override;
  }
  window.localStorage.setItem(RUNTIME_OVERRIDE_STORAGE_KEY, JSON.stringify(current));
}

export function getDeploymentConfig(chainId: SupportedQapitumChainId): ChainDeploymentConfig {
  const overrides = loadRuntimeDeploymentOverrides();

  if (chainId === 4663) {
    const ov = overrides[4663];
    const factoryAddress =
      normalizeOptionalAddress(ov?.factoryAddress) ??
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_MAINNET_FACTORY_ADDRESS) ??
      ROBINHOOD_MAINNET_CONTRACTS.vaultFactory;
    const verifierAdapterAddress =
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_MAINNET_VERIFIER_ADAPTER_ADDRESS) ??
      ROBINHOOD_MAINNET_CONTRACTS.pqVerifierAdapter;
    const morphoAdapterAddress =
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_MAINNET_MORPHO_ADAPTER_ADDRESS) ??
      ROBINHOOD_MAINNET_CONTRACTS.morphoAdapter;
    const rpcUrl =
      ov?.rpcUrl?.trim() ||
      process.env.NEXT_PUBLIC_MAINNET_RPC_URL?.trim() ||
      "https://rpc.mainnet.chain.robinhood.com";

    return {
      chainId: 4663,
      chainLabel: "Robinhood Chain",
      shortLabel: "Robinhood Chain · 4663",
      environment: "mainnet",
      rpcUrl,
      explorerUrl: "https://robinhoodchain.blockscout.com",
      factoryAddress,
      verifierAdapterAddress,
      morphoAdapterAddress,
      usdgAddress: ROBINHOOD_MAINNET_EXTERNAL.usdg.address,
      morphoVaultAddress: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
      releaseGates: evaluateReleaseGates({
        environment: "mainnet",
        factoryAddress,
        verifierAddress: verifierAdapterAddress,
      }),
      hasDeployedContracts: Boolean(factoryAddress),
    };
  }

  if (chainId === 46630) {
    const ov = overrides[46630];
    const factoryAddress =
      normalizeOptionalAddress(ov?.factoryAddress) ??
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_TESTNET_FACTORY_ADDRESS);
    const verifierAdapterAddress = normalizeOptionalAddress(
      process.env.NEXT_PUBLIC_TESTNET_VERIFIER_ADAPTER_ADDRESS
    );
    const usdgAddress =
      normalizeOptionalAddress(ov?.usdgAddress) ??
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_TESTNET_USDG_ADDRESS);
    const morphoVaultAddress =
      normalizeOptionalAddress(ov?.morphoVaultAddress) ??
      normalizeOptionalAddress(process.env.NEXT_PUBLIC_TESTNET_MORPHO_VAULT_ADDRESS);
    const rpcUrl =
      ov?.rpcUrl?.trim() ||
      process.env.NEXT_PUBLIC_TESTNET_RPC_URL?.trim() ||
      "https://rpc.testnet.chain.robinhood.com";

    return {
      chainId: 46630,
      chainLabel: "Robinhood Chain (46630)",
      shortLabel: "Chain 46630",
      environment: "testnet",
      rpcUrl,
      explorerUrl: "https://explorer.testnet.chain.robinhood.com",
      factoryAddress,
      verifierAdapterAddress,
      morphoAdapterAddress: normalizeOptionalAddress(
        process.env.NEXT_PUBLIC_TESTNET_MORPHO_ADAPTER_ADDRESS
      ),
      usdgAddress,
      morphoVaultAddress,
      releaseGates: evaluateReleaseGates({
        environment: "testnet",
        factoryAddress,
        verifierAddress: verifierAdapterAddress,
      }),
      hasDeployedContracts: Boolean(factoryAddress && usdgAddress && morphoVaultAddress),
    };
  }

  const ov = overrides[31337];
  const factoryAddress =
    normalizeOptionalAddress(ov?.factoryAddress) ??
    normalizeOptionalAddress(process.env.NEXT_PUBLIC_LOCAL_FACTORY_ADDRESS);
  const verifierAdapterAddress = normalizeOptionalAddress(
    process.env.NEXT_PUBLIC_LOCAL_VERIFIER_ADAPTER_ADDRESS
  );
  const usdgAddress =
    normalizeOptionalAddress(ov?.usdgAddress) ??
    normalizeOptionalAddress(process.env.NEXT_PUBLIC_LOCAL_USDG_ADDRESS);
  const morphoVaultAddress =
    normalizeOptionalAddress(ov?.morphoVaultAddress) ??
    normalizeOptionalAddress(process.env.NEXT_PUBLIC_LOCAL_MORPHO_VAULT_ADDRESS);
  const rpcUrl =
    ov?.rpcUrl?.trim() ||
    process.env.NEXT_PUBLIC_LOCAL_RPC_URL?.trim() ||
    "http://127.0.0.1:8545";

  return {
    chainId: 31337,
    chainLabel: "Custom EVM RPC (31337)",
    shortLabel: "Chain 31337",
    environment: "local",
    rpcUrl,
    explorerUrl: null,
    factoryAddress,
    verifierAdapterAddress,
    morphoAdapterAddress: normalizeOptionalAddress(
      process.env.NEXT_PUBLIC_LOCAL_MORPHO_ADAPTER_ADDRESS
    ),
    usdgAddress,
    morphoVaultAddress,
    releaseGates: evaluateReleaseGates({
      environment: "local",
      factoryAddress,
      verifierAddress: verifierAdapterAddress,
    }),
    hasDeployedContracts: Boolean(factoryAddress && usdgAddress && morphoVaultAddress),
  };
}

export function buildExplorerTxUrl(chainId: SupportedQapitumChainId, txHash: Hex | string): string | null {
  const cfg = getDeploymentConfig(chainId);
  if (!cfg.explorerUrl) return null;
  return `${cfg.explorerUrl}/tx/${txHash}`;
}

export function getDefaultPreferredChainId(): SupportedQapitumChainId {
  const explicit = Number(process.env.NEXT_PUBLIC_DEFAULT_CHAIN_ID ?? "");
  if (explicit === 4663 || explicit === 31337 || explicit === 46630) {
    return explicit;
  }
  return 4663;
}
