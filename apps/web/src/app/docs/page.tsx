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
          toolkit, <code className="qp-code">@qapitum/sdk</code> standalone recovery CLI, and
          Cancun EVM smart-contract architecture on Robinhood Chain (Chain ID 4663).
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
            gas-paying EVM private key on Robinhood Chain:
          </p>
          <pre className="rounded-[10px] bg-sunken border border-line p-4 font-mono text-xs text-fg-2 overflow-x-auto">
{`# 1. Generate ML-DSA-44 keypair + Argon2id/AES-256-GCM encrypted backup
pnpm cli keygen --out ./my-vault-backup.json --passphrase "your-strong-passphrase"

# 2. Verify backup decryption and check binding against an onchain QapitumVault
pnpm cli verify-backup --backup ./my-vault-backup.json --passphrase "your-strong-passphrase" \\
  --vault 0xYourVaultAddress --rpc https://rpc.mainnet.chain.robinhood.com

# 3. Inspect vault principal, yield, shares, and next authorization nonce
pnpm cli status --vault 0xYourVaultAddress --rpc https://rpc.mainnet.chain.robinhood.com

# 4. Execute PQ-authorized exit from ANY gas-paying EVM account (zero website needed)
pnpm cli withdraw --vault 0xYourVaultAddress --amount 1000 --recipient 0xYourDestination \\
  --backup ./my-vault-backup.json --passphrase "your-strong-passphrase" \\
  --rpc https://rpc.mainnet.chain.robinhood.com --private-key 0xAnyGasPayerKey`}
          </pre>
        </GlassCard>

        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">
            2. Signing a Strategy-Bound Withdrawal with <code className="qp-code">@qapitum/crypto</code>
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
    chainId: 4663n,
    vault: vaultAddress,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd",
    protocolFeeBps: 300,
    targetAddress: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168",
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
            3. Live Mainnet Contracts on Robinhood Chain (4663)
          </h2>
          <pre className="rounded-[10px] bg-sunken border border-line p-4 font-mono text-xs text-fg-2 overflow-x-auto">
{`QapitumVaultFactory : 0x1C6A7ABb4CfD08304823fa3A4cBC350fe773e0D7
PQVerifierAdapter   : 0x97FC22D7Acb42bE3183AAe82Cd3718598e774c08
MLDSA44Verifier     : 0xa6658B79059c29E65e504eb137D998e98f4560Db
MorphoAdapter       : 0x8aE137251BBF01BC762A7df8fc48C359B17Bc317
f1600Helper         : 0xA4ED2f2902f7993592314BCFa7D9671FD446c21e
Yield Burn Sink     : 0x000000000000000000000000000000000000dEaD (300 bps = 3.00% of net realized yield)`}
          </pre>
        </GlassCard>

        <GlassCard tone="elevated" padding="lg" className="space-y-3">
          <h2 className="text-lg font-medium text-fg">4. Monorepo Package Architecture</h2>
          <ul className="space-y-2 text-sm text-fg-2">
            <li>
              <code className="text-accent font-mono">@qapitum/config</code>: Verified Robinhood
              Chain (<code className="qp-code">4663</code>) and Morpho{" "}
              <code className="qp-code">VaultV2</code> contract registry and fee bounds.
            </li>
            <li>
              <code className="text-accent font-mono">@qapitum/crypto</code>: Pure FIPS 204
              ML-DSA-44/65, 20,545-byte NTT <code className="qp-code">pkBlob</code> builder,
              strategy/fee-bound 320-byte encoder, Argon2id + AES-256-GCM backups, and ML-KEM-768
              transfer envelopes.
            </li>
            <li>
              <code className="text-accent font-mono">@qapitum/sdk</code>: Typed viem vault and
              ERC-4626 staking client, standalone recovery CLI, and live Robinhood Chain telemetry
              reader.
            </li>
            <li>
              <code className="text-accent font-mono">contracts/</code>: Solidity 0.8.28 Cancun EVM
              suite (<code className="qp-code">QapitumVaultFactory</code>,{" "}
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
