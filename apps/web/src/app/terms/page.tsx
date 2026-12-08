import React from "react";
import { GlassCard } from "@qapitum/ui";

export default function TermsPage() {
  return (
    <div className="qp-container [&>*]:max-w-[920px] py-12 md:py-16 space-y-6">
      <h1 className="text-3xl font-medium tracking-tight text-fg">Terms of Use</h1>
      <GlassCard tone="elevated" padding="lg" className="space-y-4 text-sm leading-relaxed text-fg-2">
        <p>
          Qapitum provides open-source smart-contract software, client-side post-quantum
          cryptographic tooling, and a non-custodial interface for interacting with decentralized
          protocols on Robinhood Chain.
        </p>
        <p>
          <strong className="text-fg">Non-Custodial Software:</strong> Qapitum never takes
          possession of your USDG, ECDSA wallet keys, or NIST FIPS 204 ML-DSA-44 secret keys. You
          are solely responsible for safeguarding your ML-DSA-44 recovery backups and passphrases.
          Because Qapitum vaults intentionally omit administrative key-reset backdoors, losing all
          copies of your ML-DSA-44 secret key will permanently lock assets held in your vault.
        </p>
        <p>
          <strong className="text-fg">No Financial Advice or Guaranteed Yield:</strong>{" "}
          Variable lending rates observed on Morpho markets fluctuate continuously with borrower
          utilization and market conditions and are never guaranteed.
        </p>
        <p>
          <strong className="text-fg">Independent Protocol Notice:</strong> Qapitum is an
          independent software project and is not affiliated with or endorsed by Robinhood, Morpho,
          Paxos, Global Dollar Network, or Fireblocks Labs.
        </p>
      </GlassCard>
    </div>
  );
}
