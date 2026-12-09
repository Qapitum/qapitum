import React from "react";
import { GlassBadge, GlassCard } from "@qapitum/ui";

export default function RisksPage() {
  return (
    <div className="qp-container [&>*]:max-w-[920px] py-12 md:py-16 space-y-6">
      <div className="space-y-2">
        <GlassBadge tone="amber">Risk Disclosures</GlassBadge>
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
            Qapitum Personal Vaults enforce mandatory onchain ML-DSA-44 verification without any
            admin multisig or ECDSA owner override. If you lose your ML-DSA-44 secret key and all
            Argon2id + AES-256-GCM encrypted backups, nobody can recover or withdraw funds from
            your personal vault.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            2. Smart-Contract & Cryptographic Implementation Risk
          </h2>
          <p>
            Interacting with decentralized smart contracts on Robinhood Chain carries inherent
            technical risk across ERC-20, ERC-4626, and post-quantum signature verification layers.
            Never supply capital you cannot afford to place at smart-contract risk.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            3. Morpho Market Utilization & Bad-Debt Risk
          </h2>
          <p>
            USDG supplied into Steakhouse USDG (Morpho VaultV2) is lent to overcollateralized
            borrowers. High market utilization can temporarily constrain instant withdrawal
            liquidity, and severe collateral liquidation shortfalls could impact share value.
          </p>
        </div>

        <div>
          <h2 className="text-base font-medium text-fg mb-1">
            4. Stablecoin (USDG) & L2 Sequencer Risk
          </h2>
          <p>
            Positions are denominated in USDG (<code className="qp-code">0x5fc5...d168</code>) on
            Robinhood Chain (Chain ID 4663). Users remain exposed to USDG issuer reserve risk and
            Robinhood Chain sequencer liveness.
          </p>
        </div>
      </GlassCard>
    </div>
  );
}
