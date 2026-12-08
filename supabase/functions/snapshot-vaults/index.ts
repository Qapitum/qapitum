import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createPublicClient, http, parseAbi } from "https://esm.sh/viem@2.23.0";

const vaultReadAbi = parseAbi([
  "function positionSummary() view returns (uint256 currentShares, uint256 grossPositionAssets, uint256 remainingCostBasisAssets, uint256 unrealizedGainAssets, uint256 estimatedFeeOnFullExit, uint256 estimatedNetPositionAssets)",
  "function lossCarryforwardAssets() view returns (uint256)",
  "function cumulativeFeesPaidAssets() view returns (uint256)"
]);

Deno.serve(async (req: Request) => {
  try {
    const cronSecret = Deno.env.get("INDEXER_WEBHOOK_SECRET");
    if (!cronSecret || req.headers.get("x-indexer-secret") !== cronSecret) {
      return Response.json({ error: "Unauthorized snapshot invocation" }, { status: 401 });
    }

    const { chainId, rpcUrl, environmentMode } = await req.json();
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const client = createPublicClient({ transport: http(rpcUrl) });
    const latestBlock = await client.getBlock();

    const { data: vaults } = await supabase
      .from("vault_registry")
      .select("vault_address")
      .eq("chain_id", chainId)
      .eq("canonical_reorged", false);

    let totalManaged = 0n;
    let totalFees = 0n;

    for (const v of vaults ?? []) {
      const addr = v.vault_address as `0x${string}`;
      const [summary, lossCarry, feesPaid] = await Promise.all([
        client.readContract({ address: addr, abi: vaultReadAbi, functionName: "positionSummary" }),
        client.readContract({
          address: addr,
          abi: vaultReadAbi,
          functionName: "lossCarryforwardAssets"
        }),
        client.readContract({
          address: addr,
          abi: vaultReadAbi,
          functionName: "cumulativeFeesPaidAssets"
        })
      ]);

      totalManaged += summary[1];
      totalFees += feesPaid;

      await supabase.from("vault_snapshots").upsert(
        {
          chain_id: chainId,
          vault_address: addr.toLowerCase(),
          block_number: Number(latestBlock.number),
          block_hash: latestBlock.hash,
          tracked_shares: summary[0].toString(),
          gross_position_assets: summary[1].toString(),
          cost_basis_assets: summary[2].toString(),
          unrealized_gain_assets: summary[3].toString(),
          loss_carryforward_assets: lossCarry.toString(),
          estimated_fee_assets: summary[4].toString(),
          canonical_reorged: false
        },
        { onConflict: "chain_id,vault_address,block_number" }
      );
    }

    await supabase.from("protocol_metrics").upsert(
      {
        chain_id: chainId,
        environment_mode: environmentMode,
        total_vaults: (vaults ?? []).length,
        total_managed_assets: totalManaged.toString(),
        cumulative_fees_assets: totalFees.toString(),
        latest_indexed_block: Number(latestBlock.number),
        updated_at: new Date().toISOString()
      },
      { onConflict: "chain_id,environment_mode" }
    );

    return Response.json({
      ok: true,
      chainId,
      vaultsSnapshotted: (vaults ?? []).length,
      blockNumber: Number(latestBlock.number)
    });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Snapshot failure" },
      { status: 500 }
    );
  }
});
