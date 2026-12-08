import React from "react";
import { GlassBadge, GlassCard } from "@qapitum/ui";

export default function RisksPage() {
  return (
    <div className="qp-container [&>*]:max-w-[920px] py-12 md:py-16 space-y-6">
      <div className="space-y-2">
        <GlassBadge tone="amber">Mandatory Risk Disclosures</GlassBadge>
        <h1 className="text-3xl font-medium tracking-tight text-fg">
          Protocol, Market & Cryptographic Risks
        </h1>
      </div>

      <GlassCard tone="elevated" padding="lg" className="space-y-4 text-sm leading-relaxed text-fg-2">
        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            1. Post-Quantum Key Loss Risk (Irreversible)
          </h2>
          <p>
            Qapitum vaults enforce mandatory onchain ML-DSA-44 verification without any admin
            multisig or ECDSA owner override. If you lose your ML-DSA-44 secret key and all
            Argon2id + AES-256-GCM encrypted backups, nobody can recover or withdraw funds from
            your personal vault.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            2. Smart-Contract & Verifier Pre-Audit Risk
          </h2>
          <p>
            While Qapitum&apos;s contracts and the pinned <code className="qp-code">MLDSA44Verifier</code> are tested via unit,
            fuzz, invariant, and fork suites, software defects may still exist. Mainnet financial
            writes remain disabled until external security audits complete.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            3. Morpho Market Utilization & Bad-Debt Risk
          </h2>
          <p>
            USDG supplied into Morpho VaultV2 markets is lent to overcollateralized borrowers. High
            market utilization can temporarily constrain instant withdrawal liquidity, and severe
            collateral liquidation failures could result in principal loss on underlying Morpho
            shares.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            4. Stablecoin (USDG) & L2 Sequencer Risk
          </h2>
          <p>
            Qapitum vaults denominate accounting in USDG (<code className="qp-code">0x5fc5...d168</code>) on Robinhood Chain. Users
            remain exposed to USDG issuer/reserve risk and Robinhood Chain sequencer liveness.
          </p>
        </div>
      </GlassCard>
    </div>
  );
}
