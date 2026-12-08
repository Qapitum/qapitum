import React from "react";
import { GlassBadge, GlassCard } from "@qapitum/ui";

export default function DocsPage() {
  return (
    <div className="qp-container [&>*]:max-w-[920px] py-12 md:py-16 space-y-10">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <GlassBadge tone="verified">Developer & Recovery Documentation</GlassBadge>
          <a
            href="https://github.com/Qapitum/qapitum"
            target="_blank"
            rel="noopener noreferrer"
            className="qp-link text-xs font-mono"
          >
            github.com/Qapitum/qapitum
          </a>
        </div>
        <h1 className="text-3xl sm:text-4xl font-medium tracking-tight text-fg">
          Building, Verifying & Exiting Independently with Qapitum
        </h1>
        <p className="text-base text-fg-2 leading-relaxed">
          Reference guide for the <code className="qp-code">@qapitum/crypto</code> post-quantum
          toolkit, <code className="qp-code">@qapitum/sdk</code> standalone recovery CLI, Foundry
          contract suite, and PGlite Row-Level Security verification.
        </p>
      </div>

      <div className="space-y-6">
        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">
            1. Standalone CLI for Key Backup Verification & Independent Exit
          </h2>
          <p className="text-sm text-fg-2 leading-relaxed">
            If the Qapitum web interface is unavailable or your original ECDSA funding wallet is
            lost, you can verify your encrypted backup and withdraw directly onchain from any
            gas-paying EVM private key:
          </p>
          <pre className="rounded-[10px] bg-sunken border border-line p-4 font-mono text-xs text-fg-2 overflow-x-auto">
{`# 1. Generate ML-DSA-44 keypair + Argon2id/AES-256-GCM encrypted backup
pnpm cli keygen --out ./my-vault-backup.json --passphrase "your-strong-passphrase"

# 2. Verify backup decryption and check binding against an onchain QapitumVault
pnpm cli verify-backup --backup ./my-vault-backup.json --passphrase "your-strong-passphrase" \\
  --vault 0xYourVaultAddress --rpc https://rpc.testnet.chain.robinhood.com

# 3. Inspect vault principal, yield, shares, and next authorization nonce
pnpm cli status --vault 0xYourVaultAddress --rpc https://rpc.testnet.chain.robinhood.com

# 4. Execute PQ-authorized exit from ANY gas-paying EVM account (zero website or Supabase needed)
pnpm cli withdraw --vault 0xYourVaultAddress --amount 1000 --recipient 0xYourDestination \\
  --backup ./my-vault-backup.json --passphrase "your-strong-passphrase" \\
  --rpc https://rpc.testnet.chain.robinhood.com --private-key 0xAnyGasPayerKey`}
          </pre>
        </GlassCard>

        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">
            2. Reproducible Test & Verification Suite
          </h2>
          <pre className="rounded-[10px] bg-sunken border border-line p-4 font-mono text-xs text-fg-2 overflow-x-auto">
{`# Install workspace dependencies
pnpm install

# Run full Vitest suite (crypto, SDK, PGlite RLS, and live Anvil EVM + CLI interop)
pnpm test

# Run Foundry Solidity unit, fuzz, and 960-call stateful invariant tests
cd contracts && forge test -vv

# Run copy hygiene check (enforces brand casing and punctuation rules)
node scripts/check-copy-hygiene.mjs`}
          </pre>
        </GlassCard>

        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">
            3. Signing a Strategy-Bound Withdrawal with <code className="qp-code">@qapitum/crypto</code>
          </h2>
          <pre className="rounded-[10px] bg-sunken border border-line p-4 font-mono text-xs text-fg-2 overflow-x-auto">
{`import {
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signVaultAuthorization
} from "@qapitum/crypto";

const keyPair = generatePqKeyPair("ML-DSA-44");
const pkBlob = prepareMlDsa44PkBlob(keyPair.publicKey, keyPair.seed); // 20,545-byte NTT runtime

const signedExit = signVaultAuthorization(
  {
    chainId: 46630n,
    vault: vaultAddress,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: morphoVaultAddress,
    protocolFeeBps: 0,
    targetAddress: usdgAddress,
    primaryAmount: 5_000_000_000n, // 5,000.000000 USDG
    recipient: destinationAddress,
    minOutput: 4_995_000_000n,
    nonce: 1n,
    deadline: BigInt(Math.floor(Date.now() / 1000) + 3600)
  },
  keyPair.secretKey
);`}
          </pre>
        </GlassCard>

        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">
            4. Monorepo Package Architecture
          </h2>
          <ul className="space-y-2 text-sm text-fg-2">
            <li>
              <code className="text-accent font-mono">@qapitum/config</code>: Verified Robinhood
              Chain (<code className="qp-code">4663</code> / <code className="qp-code">46630</code>)
              and Morpho <code className="qp-code">VaultV2</code> registry, fee caps, and release gates.
            </li>
            <li>
              <code className="text-accent font-mono">@qapitum/crypto</code>: Pure FIPS 204
              ML-DSA-44/65, 20,545-byte NTT <code className="qp-code">pkBlob</code> builder,
              strategy/fee-bound 320-byte encoder, Argon2id + AES-256-GCM backups, and ML-KEM-768
              transfer envelopes.
            </li>
            <li>
              <code className="text-accent font-mono">@qapitum/sdk</code>: Typed viem vault client,
              standalone recovery CLI, Morpho live telemetry reader, offline-tolerant Supabase sync,
              and deterministic demo simulator.
            </li>
            <li>
              <code className="text-accent font-mono">contracts/</code>: Foundry Cancun EVM suite (
              <code className="qp-code">QapitumVaultFactory</code>,{" "}
              <code className="qp-code">QapitumVault</code>,{" "}
              <code className="qp-code">PQVerifierAdapter</code>,{" "}
              <code className="qp-code">MorphoAdapter</code>, and pinned{" "}
              <code className="qp-code">MLDSA44Verifier</code>).
            </li>
          </ul>
        </GlassCard>
      </div>
    </div>
  );
}
