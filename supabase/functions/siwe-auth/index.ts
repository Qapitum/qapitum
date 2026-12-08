import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { verifyMessage } from "https://esm.sh/viem@2.23.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};

interface SiweVerifyRequest {
  message: string;
  signature: `0x${string}`;
  walletAddress: `0x${string}`;
  chainId: number;
  nonce: string;
}

const MAX_SIWE_TTL_MS = 24 * 60 * 60 * 1000;

function extractSiweHeaderDomain(message: string): string | null {
  const firstLine = message.split(/\r?\n/)[0]?.trim() ?? "";
  const suffix = " wants you to sign in with your Ethereum account:";
  if (!firstLine.endsWith(suffix)) return null;
  const domain = firstLine.slice(0, -suffix.length).trim().toLowerCase();
  return domain.length > 0 ? domain : null;
}

function extractSiweField(message: string, fieldName: string): string | null {
  const prefix = `${fieldName}: `;
  for (const line of message.split(/\r?\n/)) {
    if (line.startsWith(prefix)) {
      return line.slice(prefix.length).trim();
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as SiweVerifyRequest;
    if (
      !body?.message ||
      !body?.signature ||
      !/^0x[0-9a-fA-F]{40}$/.test(body.walletAddress ?? "") ||
      !Number.isInteger(body.chainId) ||
      body.chainId <= 0 ||
      !body.nonce ||
      !/^[a-zA-Z0-9]{16,128}$/.test(body.nonce)
    ) {
      return Response.json(
        { error: "Invalid SIWE verification request parameters" },
        { status: 400, headers: corsHeaders }
      );
    }

    const allowedDomains = (
      Deno.env.get("ALLOWED_SIWE_DOMAINS") ?? "qapitum.tech,localhost,127.0.0.1"
    )
      .split(",")
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);

    const domain = extractSiweHeaderDomain(body.message);
    const domainHost = domain?.split(":")[0] ?? "";
    if (!domain || (!allowedDomains.includes(domain) && !allowedDomains.includes(domainHost))) {
      return Response.json(
        { error: "SIWE domain mismatch or untrusted origin" },
        { status: 400, headers: corsHeaders }
      );
    }

    const msgAddressLine = body.message.split(/\r?\n/)[1]?.trim() ?? "";
    if (msgAddressLine.toLowerCase() !== body.walletAddress.toLowerCase()) {
      return Response.json(
        { error: "SIWE message account does not match walletAddress" },
        { status: 400, headers: corsHeaders }
      );
    }

    const msgNonce = extractSiweField(body.message, "Nonce");
    if (msgNonce !== body.nonce) {
      return Response.json(
        { error: "SIWE message does not bind the supplied nonce" },
        { status: 400, headers: corsHeaders }
      );
    }

    const msgChainId = extractSiweField(body.message, "Chain ID");
    if (!msgChainId || Number(msgChainId) !== body.chainId) {
      return Response.json(
        { error: "SIWE message Chain ID does not match requested chainId" },
        { status: 400, headers: corsHeaders }
      );
    }

    const issuedAtRaw = extractSiweField(body.message, "Issued At");
    const expirationRaw = extractSiweField(body.message, "Expiration Time");
    if (!issuedAtRaw || !expirationRaw) {
      return Response.json(
        { error: "SIWE message requires both Issued At and Expiration Time" },
        { status: 400, headers: corsHeaders }
      );
    }

    const nowMs = Date.now();
    const issuedAtMs = Date.parse(issuedAtRaw);
    const expirationMs = Date.parse(expirationRaw);
    if (
      !Number.isFinite(issuedAtMs) ||
      !Number.isFinite(expirationMs) ||
      issuedAtMs > nowMs + 60_000 ||
      expirationMs <= nowMs ||
      expirationMs - issuedAtMs > MAX_SIWE_TTL_MS
    ) {
      return Response.json(
        { error: "SIWE message timestamp is expired or outside valid session window" },
        { status: 401, headers: corsHeaders }
      );
    }

    const valid = await verifyMessage({
      address: body.walletAddress,
      message: body.message,
      signature: body.signature
    });

    if (!valid) {
      return Response.json(
        { error: "Wallet signature verification failed" },
        { status: 401, headers: corsHeaders }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceRoleKey);

    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const { data: userRes, error: userErr } = await admin.auth.getUser(token);
    if (userErr || !userRes.user) {
      return Response.json(
        { error: "Authenticated Supabase user token required to bind SIWE wallet" },
        { status: 401, headers: corsHeaders }
      );
    }

    const userId = userRes.user.id;

    // Replay guard: reject reuse of an already consumed SIWE nonce
    const { data: existingNonce } = await admin
      .from("wallet_connections")
      .select("id")
      .eq("siwe_nonce", body.nonce)
      .maybeSingle();

    if (existingNonce) {
      return Response.json(
        { error: "SIWE nonce replay rejected" },
        { status: 409, headers: corsHeaders }
      );
    }

    await admin.from("profiles").upsert(
      {
        id: userId,
        primary_wallet_address: body.walletAddress.toLowerCase(),
        updated_at: new Date().toISOString()
      },
      { onConflict: "id" }
    );

    const { error: connErr } = await admin.from("wallet_connections").upsert(
      {
        user_id: userId,
        wallet_address: body.walletAddress.toLowerCase(),
        chain_id: body.chainId,
        siwe_nonce: body.nonce,
        last_verified_at: new Date().toISOString()
      },
      { onConflict: "user_id,wallet_address,chain_id" }
    );

    if (connErr) {
      return Response.json({ error: connErr.message }, { status: 500, headers: corsHeaders });
    }

    return Response.json(
      {
        verified: true,
        userId,
        walletAddress: body.walletAddress.toLowerCase(),
        chainId: body.chainId,
        expiresAt: new Date(expirationMs).toISOString()
      },
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return Response.json(
      { error: err instanceof Error ? err.message : "Internal SIWE error" },
      { status: 500, headers: corsHeaders }
    );
  }
});
