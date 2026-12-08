import { createPublicClient, formatUnits, http, type Address } from "viem";
import { ROBINHOOD_MAINNET_EXTERNAL, robinhoodMainnetChain } from "@qapitum/config";
import { ERC20_READ_WRITE_ABI, MORPHO_VAULT_V2_ABI } from "./abis.js";

export interface LiveMorphoMarketTelemetry {
  chainId: 4663;
  chainName: string;
  blockNumber: bigint;
  fetchedAt: string;
  usdgAddress: Address;
  morphoCoreAddress: Address;
  vaultAddress: Address;
  vaultName: string;
  vaultSymbol: string;
  totalAssetsRaw: bigint;
  totalAssetsFormatted: string;
  instantLiquidityRaw: bigint;
  instantLiquidityFormatted: string;
  sharePriceUsdg: number;
  netApyPercent: number | null;
  sourceAttribution: string;
}

/**
 * Queries live onchain USDG and Steakhouse USDG Morpho VaultV2 state directly from
 * Robinhood Chain Mainnet (4663) RPC plus Morpho's official GraphQL API for net APY.
 * Never fabricates fallback APY or TVL figures if an upstream source is unreachable.
 */
export async function fetchLiveRobinhoodMorphoTelemetry(
  rpcUrl: string = robinhoodMainnetChain.rpcUrls.default.http[0] ?? "https://rpc.mainnet.chain.robinhood.com"
): Promise<LiveMorphoMarketTelemetry> {
  const client = createPublicClient({
    chain: robinhoodMainnetChain,
    transport: http(rpcUrl, { timeout: 10_000 })
  });

  const vaultAddr = ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address;
  const usdgAddr = ROBINHOOD_MAINNET_EXTERNAL.usdg.address;
  const morphoCoreAddr = ROBINHOOD_MAINNET_EXTERNAL.morphoCore.address;

  const [blockNumber, totalAssetsRaw, oneShareAssetsRaw, instantLiquidityRaw] = await Promise.all([
    client.getBlockNumber(),
    client.readContract({
      address: vaultAddr,
      abi: MORPHO_VAULT_V2_ABI,
      functionName: "totalAssets"
    }),
    client.readContract({
      address: vaultAddr,
      abi: MORPHO_VAULT_V2_ABI,
      functionName: "convertToAssets",
      args: [10n ** 18n]
    }),
    client.readContract({
      address: usdgAddr,
      abi: ERC20_READ_WRITE_ABI,
      functionName: "balanceOf",
      args: [morphoCoreAddr]
    })
  ]);

  let netApyPercent: number | null = null;
  try {
    const res = await fetch("https://api.morpho.org/graphql", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        query: `{ vaultV2ByAddress(address: "${vaultAddr}", chainId: 4663) { netApy } }`
      })
    });
    if (res.ok) {
      const data = (await res.json()) as {
        data?: { vaultV2ByAddress?: { netApy?: number | null } };
      };
      const rawApy = data?.data?.vaultV2ByAddress?.netApy;
      if (typeof rawApy === "number" && Number.isFinite(rawApy)) {
        netApyPercent = Number((rawApy * 100).toFixed(2));
      }
    }
  } catch {
    netApyPercent = null;
  }

  return {
    chainId: 4663,
    chainName: robinhoodMainnetChain.name,
    blockNumber,
    fetchedAt: new Date().toISOString(),
    usdgAddress: usdgAddr,
    morphoCoreAddress: morphoCoreAddr,
    vaultAddress: vaultAddr,
    vaultName: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.name,
    vaultSymbol: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.symbol,
    totalAssetsRaw,
    totalAssetsFormatted: formatUnits(totalAssetsRaw, 6),
    instantLiquidityRaw,
    instantLiquidityFormatted: formatUnits(instantLiquidityRaw, 6),
    sharePriceUsdg: Number(formatUnits(oneShareAssetsRaw, 6)),
    netApyPercent,
    sourceAttribution: "Live Robinhood Chain RPC (4663) + Morpho GraphQL API"
  };
}
