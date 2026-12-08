import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createPublicClient, http, parseAbi } from "https://esm.sh/viem@2.23.0";

const ROBINHOOD_RPC = "https://rpc.mainnet.chain.robinhood.com";
const ROBINHOOD_USDG = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const MORPHO_CORE = "0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010";
const STEAKHOUSE_USDG_V2 = "0xBeEff033F34C046626B8D0A041844C5d1A5409dd";

const vaultAbi = parseAbi([
  "function totalAssets() view returns (uint256)",
  "function convertToAssets(uint256 shares) view returns (uint256)"
]);
const erc20Abi = parseAbi(["function balanceOf(address account) view returns (uint256)"]);

Deno.serve(async (req: Request) => {
  try {
    const cronSecret = Deno.env.get("INDEXER_WEBHOOK_SECRET");
    if (!cronSecret || req.headers.get("x-indexer-secret") !== cronSecret) {
      return Response.json({ error: "Unauthorized sync invocation" }, { status: 401 });
    }

    const client = createPublicClient({ transport: http(ROBINHOOD_RPC) });
    const [blockNumber, totalAssets, oneShareAssets, morphoIdleLiquidity] = await Promise.all([
      client.getBlockNumber(),
      client.readContract({
        address: STEAKHOUSE_USDG_V2,
        abi: vaultAbi,
        functionName: "totalAssets"
      }),
      client.readContract({
        address: STEAKHOUSE_USDG_V2,
        abi: vaultAbi,
        functionName: "convertToAssets",
        args: [10n ** 18n]
      }),
      client.readContract({
        address: ROBINHOOD_USDG,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [MORPHO_CORE]
      })
    ]);

    // Fetch live netApy from Morpho GraphQL API
    let netApyBps = 0;
    try {
      const gqlRes = await fetch("https://api.morpho.org/graphql", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          query: `{ vaultV2ByAddress(address: "${STEAKHOUSE_USDG_V2}", chainId: 4663) { netApy } }`
        })
      });
      const gqlJson = await gqlRes.json();
      const apyFloat = Number(gqlJson?.data?.vaultV2ByAddress?.netApy ?? 0);
      if (Number.isFinite(apyFloat) && apyFloat >= 0) {
        netApyBps = Math.round(apyFloat * 10_000);
      }
    } catch {
      netApyBps = 0;
    }

    // Scale 6-decimal USDG per 1e18 shares into 27-decimal ray
    const sharePriceRay = oneShareAssets * 10n ** 21n;

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    await supabase.from("yield_snapshots").upsert(
      {
        chain_id: 4663,
        morpho_vault_address: STEAKHOUSE_USDG_V2.toLowerCase(),
        vault_symbol: "steakUSDG",
        block_number: Number(blockNumber),
        total_assets: totalAssets.toString(),
        available_liquidity: morphoIdleLiquidity.toString(),
        net_apy_bps: netApyBps,
        share_price_ray: sharePriceRay.toString()
      },
      { onConflict: "chain_id,morpho_vault_address,block_number" }
    );

    return Response.json({
      ok: true,
      chainId: 4663,
      blockNumber: Number(blockNumber),
      totalAssets: totalAssets.toString(),
      netApyBps
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Morpho sync failure" },
      { status: 500 }
    );
  }
});
