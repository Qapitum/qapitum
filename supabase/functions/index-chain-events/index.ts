import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { createPublicClient, http, parseAbiItem } from "https://esm.sh/viem@2.23.0";

const VAULT_EVENTS = [
  parseAbiItem(
    "event Deposited(address indexed caller, uint256 assetsSupplied, uint256 sharesMinted, uint256 newCostBasisAssets, uint256 newTrackedShares)"
  ),
  parseAbiItem(
    "event Withdrawn(uint64 indexed usedNonce, address indexed recipient, address indexed submitter, uint256 sharesBurned, uint256 grossAssetsOut, uint256 principalPortion, uint256 realizedGain, uint256 realizedLoss, uint256 protocolFee, uint256 relayerFee, uint256 netAssetsToRecipient)"
  ),
  parseAbiItem(
    "event PqKeyRotated(uint64 indexed usedNonce, address indexed oldPkBlob, address indexed newPkBlob, bytes32 newPkBlobCodehash, bytes32 newTrDigest)"
  )
];

Deno.serve(async (req: Request) => {
  try {
    const cronSecret = Deno.env.get("INDEXER_WEBHOOK_SECRET");
    if (!cronSecret || req.headers.get("x-indexer-secret") !== cronSecret) {
      return Response.json({ error: "Unauthorized indexer invocation" }, { status: 401 });
    }

    const { chainId, rpcUrl, fromBlock, toBlock, vaultAddresses } = await req.json();
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );
    const client = createPublicClient({ transport: http(rpcUrl) });

    // Reorg check against most recent indexed block hash
    const { data: latestRow } = await supabase
      .from("indexed_transactions")
      .select("block_number, block_hash")
      .eq("chain_id", chainId)
      .eq("canonical_reorged", false)
      .order("block_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (latestRow) {
      const chainBlock = await client.getBlock({ blockNumber: BigInt(latestRow.block_number) });
      if (chainBlock.hash.toLowerCase() !== String(latestRow.block_hash).toLowerCase()) {
        await supabase.rpc("mark_reorged_from_block", {
          p_chain_id: chainId,
          p_fork_block: latestRow.block_number
        });
      }
    }

    const logs = await client.getLogs({
      address: vaultAddresses,
      events: VAULT_EVENTS,
      fromBlock: BigInt(fromBlock),
      toBlock: BigInt(toBlock)
    });

    let upserted = 0;
    for (const log of logs) {
      const eventMap: Record<string, string> = {
        Deposited: "deposited",
        Withdrawn: "withdrawn",
        PqKeyRotated: "pq_key_rotated"
      };
      const eventType = eventMap[log.eventName] ?? "deposited";
      const args = log.args as Record<string, unknown>;

      await supabase.from("indexed_transactions").upsert(
        {
          chain_id: chainId,
          tx_hash: log.transactionHash,
          log_index: log.logIndex,
          block_number: Number(log.blockNumber),
          block_hash: log.blockHash,
          vault_address: log.address.toLowerCase(),
          event_type: eventType,
          assets_amount: String(args.assetsSupplied ?? args.grossAssetsOut ?? 0),
          shares_amount: String(args.sharesMinted ?? args.sharesBurned ?? 0),
          fee_amount: String(args.protocolFee ?? 0),
          relayer_fee_amount: String(args.relayerFee ?? 0),
          used_nonce: args.usedNonce !== undefined ? Number(args.usedNonce) : null,
          canonical_reorged: false,
          payload: JSON.parse(
            JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v))
          )
        },
        { onConflict: "chain_id,tx_hash,log_index" }
      );
      upserted += 1;
    }

    return Response.json({ ok: true, chainId, indexedLogs: upserted });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Indexer failure" },
      { status: 500 }
    );
  }
});
