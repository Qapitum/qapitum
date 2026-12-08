import {
  createPublicClient,
  createWalletClient,
  http,
  parseAbi
} from "https://esm.sh/viem@2.23.0";
import { privateKeyToAccount } from "https://esm.sh/viem@2.23.0/accounts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

const vaultWriteAbi = parseAbi([
  "function withdrawAssets((uint256 amountOrShares, address recipient, uint256 minNetAssetsOut, uint64 deadline, uint128 relayerFeeCap, uint128 relayerFee, address designatedRelayer) auth, bytes pqSignature) external returns (uint256 netAssetsOut, uint256 sharesBurned)"
]);

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { chainId, rpcUrl, vaultAddress, auth, pqSignature } = body;

    // Hard safety gate: block mainnet financial writes while pre-audit release gate is active
    if (Number(chainId) === 4663 && Deno.env.get("ALLOW_AUDITED_MAINNET_WRITES") !== "true") {
      return Response.json(
        { error: "Mainnet financial writes are disabled until audit release gates pass" },
        { status: 403, headers: corsHeaders }
      );
    }

    // Strict structural validation on 2,420-byte ML-DSA-44 signature (4,842 hex chars incl 0x)
    if (typeof pqSignature !== "string" || pqSignature.length !== 4842) {
      return Response.json(
        { error: "Invalid ML-DSA-44 signature byte length (expected 2420 bytes)" },
        { status: 400, headers: corsHeaders }
      );
    }

    const relayerPk = Deno.env.get("QAPITUM_RELAYER_PRIVATE_KEY") as `0x${string}` | undefined;
    if (!relayerPk) {
      return Response.json(
        { error: "Relayer is not configured on this environment; submit directly from wallet" },
        { status: 503, headers: corsHeaders }
      );
    }

    const account = privateKeyToAccount(relayerPk);
    const publicClient = createPublicClient({ transport: http(rpcUrl) });
    const walletClient = createWalletClient({ account, transport: http(rpcUrl) });

    // Simulate first so invalid PQ signatures fail fast without wasting relayer gas
    await publicClient.simulateContract({
      account,
      address: vaultAddress,
      abi: vaultWriteAbi,
      functionName: "withdrawAssets",
      args: [
        {
          amountOrShares: BigInt(auth.amountOrShares),
          recipient: auth.recipient,
          minNetAssetsOut: BigInt(auth.minNetAssetsOut),
          deadline: BigInt(auth.deadline),
          relayerFeeCap: BigInt(auth.relayerFeeCap),
          relayerFee: BigInt(auth.relayerFee),
          designatedRelayer: auth.designatedRelayer
        },
        pqSignature as `0x${string}`
      ]
    });

    const txHash = await walletClient.writeContract({
      account,
      chain: null,
      address: vaultAddress,
      abi: vaultWriteAbi,
      functionName: "withdrawAssets",
      args: [
        {
          amountOrShares: BigInt(auth.amountOrShares),
          recipient: auth.recipient,
          minNetAssetsOut: BigInt(auth.minNetAssetsOut),
          deadline: BigInt(auth.deadline),
          relayerFeeCap: BigInt(auth.relayerFeeCap),
          relayerFee: BigInt(auth.relayerFee),
          designatedRelayer: auth.designatedRelayer
        },
        pqSignature as `0x${string}`
      ]
    });

    return Response.json({ ok: true, txHash, relayerAddress: account.address }, { headers: corsHeaders });
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Relayer submission rejected" },
      { status: 400, headers: corsHeaders }
    );
  }
});
