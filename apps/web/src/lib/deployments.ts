import type { Address } from "viem";
import {
  evaluateReleaseGates,
  localAnvilChain,
  ROBINHOOD_MAINNET_EXTERNAL,
  robinhoodMainnetChain,
  robinhoodTestnetChain,
  type QapitumEnvironment,
  type ReleaseGateStatus
} from "@qapitum/config";

export interface ChainDeploymentConfig {
  chainId: 31337 | 46630 | 4663;
  chainName: string;
  environment: QapitumEnvironment;
  rpcUrl: string;
  explorerUrl: string | null;
  factoryAddress: Address | null;
  verifierAddress: Address | null;
  assetAddress: Address | null;
  morphoVaultAddress: Address | null;
  isTestnetFaucetToken: boolean;
  releaseGates: ReleaseGateStatus;
}

export interface RuntimeDeploymentOverride {
  chainId: 31337 | 46630;
  rpcUrl?: string;
  factoryAddress?: Address;
  verifierAddress?: Address;
  assetAddress?: Address;
  morphoVaultAddress?: Address;
}

const OVERRIDE_STORAGE_KEY = "qapitum.deployment_overrides.v1";

function parseAddress(val?: string | null): Address | null {
  if (!val) return null;
  const trimmed = val.trim();
  return /^0x[0-9a-fA-F]{40}$/.test(trimmed) ? (trimmed as Address) : null;
}

export function readStoredDeploymentOverrides(): Partial<
  Record<31337 | 46630, RuntimeDeploymentOverride>
> {
  if (typeof window === "undefined") return {};
  const result: Partial<Record<31337 | 46630, RuntimeDeploymentOverride>> = {};

  try {
    const raw = window.localStorage.getItem(OVERRIDE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<string, RuntimeDeploymentOverride>>;
      if (parsed["31337"]) result[31337] = parsed["31337"];
      if (parsed["46630"]) result[46630] = parsed["46630"];
    }
  } catch {
    // ignore malformed storage
  }

  // Allow Playwright E2E or developer console injection via window.__QAPITUM_DEPLOYMENT_OVERRIDE__
  const winOverride = (
    window as unknown as { __QAPITUM_DEPLOYMENT_OVERRIDE__?: RuntimeDeploymentOverride }
  ).__QAPITUM_DEPLOYMENT_OVERRIDE__;
  if (winOverride && (winOverride.chainId === 31337 || winOverride.chainId === 46630)) {
    result[winOverride.chainId] = {
      ...(result[winOverride.chainId] ?? {}),
      ...winOverride
    };
  }

  // Allow URL query parameters (?chain=31337&factory=0x...&verifier=0x...&rpc=...)
  try {
    const sp = new URLSearchParams(window.location.search);
    const qFactory = parseAddress(sp.get("factory"));
    const qChain = Number(sp.get("chain") || "31337");
    if (qFactory && (qChain === 31337 || qChain === 46630)) {
      result[qChain] = {
        ...(result[qChain] ?? {}),
        chainId: qChain,
        factoryAddress: qFactory,
        verifierAddress: parseAddress(sp.get("verifier")) ?? result[qChain]?.verifierAddress,
        assetAddress: parseAddress(sp.get("asset")) ?? result[qChain]?.assetAddress,
        morphoVaultAddress:
          parseAddress(sp.get("morphoVault")) ?? result[qChain]?.morphoVaultAddress,
        rpcUrl: sp.get("rpc") ?? result[qChain]?.rpcUrl
      };
    }
  } catch {
    // ignore URL parse error
  }

  return result;
}

export function saveDeploymentOverride(override: RuntimeDeploymentOverride): void {
  if (typeof window === "undefined") return;
  const current = readStoredDeploymentOverrides();
  current[override.chainId] = override;
  window.localStorage.setItem(OVERRIDE_STORAGE_KEY, JSON.stringify(current));
}

export function clearDeploymentOverride(chainId: 31337 | 46630): void {
  if (typeof window === "undefined") return;
  const current = readStoredDeploymentOverrides();
  delete current[chainId];
  window.localStorage.setItem(OVERRIDE_STORAGE_KEY, JSON.stringify(current));
}

export function getChainDeploymentConfig(chainId: 31337 | 46630 | 4663): ChainDeploymentConfig {
  const overrides = readStoredDeploymentOverrides();

  if (chainId === 31337) {
    const ov = overrides[31337];
    const factoryAddress =
      ov?.factoryAddress ??
      parseAddress(process.env.NEXT_PUBLIC_LOCAL_FACTORY_ADDRESS) ??
      (process.env.NEXT_PUBLIC_QAPITUM_ENV === "local"
        ? parseAddress(process.env.NEXT_PUBLIC_QAPITUM_FACTORY_ADDRESS)
        : null);
    const verifierAddress =
      ov?.verifierAddress ??
      parseAddress(process.env.NEXT_PUBLIC_LOCAL_VERIFIER_ADDRESS) ??
      parseAddress(process.env.NEXT_PUBLIC_QAPITUM_MLDSA44_VERIFIER_ADDRESS) ??
      factoryAddress;
    const assetAddress =
      ov?.assetAddress ?? parseAddress(process.env.NEXT_PUBLIC_LOCAL_ASSET_ADDRESS);
    const morphoVaultAddress =
      ov?.morphoVaultAddress ?? parseAddress(process.env.NEXT_PUBLIC_LOCAL_MORPHO_VAULT_ADDRESS);
    const rpcUrl =
      ov?.rpcUrl ??
      process.env.NEXT_PUBLIC_LOCAL_RPC_URL ??
      process.env.NEXT_PUBLIC_LOCAL_EVM_RPC_URL ??
      localAnvilChain.rpcUrls.default.http[0]!;

    return {
      chainId: 31337,
      chainName: localAnvilChain.name,
      environment: "local",
      rpcUrl,
      explorerUrl: null,
      factoryAddress,
      verifierAddress,
      assetAddress,
      morphoVaultAddress,
      isTestnetFaucetToken: true,
      releaseGates: evaluateReleaseGates({
        environment: "local",
        factoryAddress,
        verifierAddress
      })
    };
  }

  if (chainId === 46630) {
    const ov = overrides[46630];
    const factoryAddress =
      ov?.factoryAddress ??
      parseAddress(process.env.NEXT_PUBLIC_TESTNET_FACTORY_ADDRESS) ??
      (process.env.NEXT_PUBLIC_QAPITUM_ENV === "testnet"
        ? parseAddress(process.env.NEXT_PUBLIC_QAPITUM_FACTORY_ADDRESS)
        : null);
    const verifierAddress =
      ov?.verifierAddress ??
      parseAddress(process.env.NEXT_PUBLIC_TESTNET_VERIFIER_ADDRESS) ??
      parseAddress(process.env.NEXT_PUBLIC_QAPITUM_MLDSA44_VERIFIER_ADDRESS) ??
      factoryAddress;
    const assetAddress =
      ov?.assetAddress ?? parseAddress(process.env.NEXT_PUBLIC_TESTNET_ASSET_ADDRESS);
    const morphoVaultAddress =
      ov?.morphoVaultAddress ?? parseAddress(process.env.NEXT_PUBLIC_TESTNET_MORPHO_VAULT_ADDRESS);
    const rpcUrl =
      ov?.rpcUrl ??
      process.env.NEXT_PUBLIC_TESTNET_RPC_URL ??
      process.env.NEXT_PUBLIC_ROBINHOOD_TESTNET_RPC_URL ??
      robinhoodTestnetChain.rpcUrls.default.http[0]!;

    return {
      chainId: 46630,
      chainName: robinhoodTestnetChain.name,
      environment: "testnet",
      rpcUrl,
      explorerUrl: robinhoodTestnetChain.blockExplorers.default.url,
      factoryAddress,
      verifierAddress,
      assetAddress,
      morphoVaultAddress,
      isTestnetFaucetToken: true,
      releaseGates: evaluateReleaseGates({
        environment: "testnet",
        factoryAddress,
        verifierAddress
      })
    };
  }

  return {
    chainId: 4663,
    chainName: robinhoodMainnetChain.name,
    environment: "mainnet",
    rpcUrl:
      process.env.NEXT_PUBLIC_MAINNET_RPC_URL ?? robinhoodMainnetChain.rpcUrls.default.http[0]!,
    explorerUrl: robinhoodMainnetChain.blockExplorers.default.url,
    factoryAddress: parseAddress(process.env.NEXT_PUBLIC_MAINNET_FACTORY_ADDRESS),
    verifierAddress: parseAddress(process.env.NEXT_PUBLIC_MAINNET_VERIFIER_ADDRESS),
    assetAddress: ROBINHOOD_MAINNET_EXTERNAL.usdg.address,
    morphoVaultAddress: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
    isTestnetFaucetToken: false,
    releaseGates: evaluateReleaseGates({
      environment: "mainnet",
      factoryAddress: process.env.NEXT_PUBLIC_MAINNET_FACTORY_ADDRESS,
      verifierAddress: process.env.NEXT_PUBLIC_MAINNET_VERIFIER_ADDRESS
    })
  };
}

export function buildExplorerTxUrl(chainId: number | null, txHash: string): string | null {
  if (chainId === 46630) {
    return `${robinhoodTestnetChain.blockExplorers.default.url}/tx/${txHash}`;
  }
  if (chainId === 4663) {
    return `${robinhoodMainnetChain.blockExplorers.default.url}/tx/${txHash}`;
  }
  return null;
}

export function buildExplorerAddressUrl(chainId: number | null, address: string): string | null {
  if (chainId === 46630) {
    return `${robinhoodTestnetChain.blockExplorers.default.url}/address/${address}`;
  }
  if (chainId === 4663) {
    return `${robinhoodMainnetChain.blockExplorers.default.url}/address/${address}`;
  }
  return null;
}
