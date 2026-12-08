import React from "react";
import { GlassCard } from "@qapitum/ui";

export default function PrivacyPage() {
  return (
    <div className="qp-container [&>*]:max-w-[920px] py-12 md:py-16 space-y-6">
      <h1 className="text-3xl font-medium tracking-tight text-fg">Privacy Policy</h1>
      <GlassCard tone="elevated" padding="lg" className="space-y-4 text-sm leading-relaxed text-fg-2">
        <p>
          Qapitum is architected for strict cryptographic data minimization:
        </p>
        <ul className="list-disc pl-5 space-y-2">
          <li>
            <strong className="text-fg">Zero Plaintext Key Collection:</strong> ML-DSA-44
            key generation, signing, and Argon2id key stretching run exclusively inside your local
            browser or Web Worker environment. Plaintext secret keys and passphrases are never
            transmitted over the network.
          </li>
          <li>
            <strong className="text-fg">Public Blockchain Data:</strong> Transactions
            broadcast to Robinhood Chain or Robinhood Chain Testnet (including wallet addresses,
            <code className="qp-code">pkBlob</code> bytecode, and ML-DSA-44 signatures) are permanently public onchain.
          </li>
          <li>
            <strong className="text-fg">Optional Encrypted Cloud Sync:</strong> If you opt
            in to Supabase encrypted backup storage, only authenticated AES-256-GCM ciphertext,
            Argon2id salt/parameters, and your public key fingerprint are stored under Row-Level
            Security.
          </li>
        </ul>
      </GlassCard>
    </div>
  );
}
