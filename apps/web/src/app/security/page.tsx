import React from "react";
import { Check, Minus } from "lucide-react";
import { QAPITUM_UPSTREAM_PINS } from "@qapitum/config";
import { GlassBadge } from "@qapitum/ui";
import { PageOpening } from "../../components/layout/PageOpening";
import { Chapter, ContinueReading, Ledger, StatusMark } from "../../components/editorial/Editorial";

const PROTECTED = [
  ["Exit authorization", "Every withdrawal and redemption requires an ML-DSA-44 signature verified onchain."],
  ["Recipient and amount", "The signed payload fixes the recipient, the exact amount and the minimum output."],
  ["Strategy and fee", "The strategy contract and protocol fee are committed inside the signature."],
  ["Replay", "Chain ID, vault address, sequential nonce and deadline are bound into every payload."],
  ["Key rotation", "A new key can only be installed with a signature from the current key."]
];

const NOT_PROTECTED = [
  ["Lending market risk", "Morpho contracts, borrower liquidations and variable rates."],
  ["Liquidity", "Instant withdrawals can be limited when pool utilization is high."],
  ["Underlying infrastructure", "USDG issuer reserves and Robinhood Chain sequencer consensus."],
  ["After withdrawal", "Tokens sent to an ordinary ECDSA wallet carry that wallet's security."],
  ["Lost key and backup", "If both are lost, nobody, including Qapitum, can move the assets for you."]
];

const GUARDS = [
  {
    glyph: "< q",
    t: "Canonical coefficient verification",
    d: (
      <>
        <code className="qp-code">PQVerifierAdapter.verifyCanonicalPkBlob</code> scans all 5,120 packed{" "}
        <code className="qp-code">uint32</code> NTT slots onchain during enrollment and key rotation, rejecting any
        coefficient at or above 8,380,417.
      </>
    )
  },
  {
    glyph: "PoP",
    t: "Non-degeneracy and proof of possession",
    d: (
      <>
        <code className="qp-code">validateMlDsa44PublicKey</code> rejects degenerate zero-norm{" "}
        <code className="qp-code">t1</code> vectors, and enrollment requires a live ML-DSA-44 signature under{" "}
        <code className="qp-code">ACTION_ENROLL_VAULT</code>.
      </>
    )
  },
  {
    glyph: "EXTCODEHASH",
    t: "Immutable codehash pinning",
    d: (
      <>
        Each vault stores both the <code className="qp-code">pkBlob</code> address and its exact codehash,
        preventing code mutation or address collision substitution.
      </>
    )
  }
];

const BACKEND_CAN = [
  "Store encrypted backups, with Argon2id and AES-256-GCM parameters enforced by database check constraints",
  "Index vault events for your activity view",
  "Queue relayer jobs that you have already signed"
];

const BACKEND_CANNOT = [
  "Decrypt a backup without your passphrase",
  "Forge an ML-DSA-44 signature",
  "Change the recipient, amount, strategy or fee you signed",
  "Take a relayer fee above the cap committed in your payload"
];

export default function SecurityPage() {
  const verifier = QAPITUM_UPSTREAM_PINS.fireblocksMldsaVerifier;

  return (
    <>
      <PageOpening
        eyebrow="Security model"
        title={
          <>
            Defense in depth,
            <br />
            <span className="hero-title-accent">stated plainly.</span>
          </>
        }
        art="ribbon"
        badges={
          <>
            <GlassBadge tone="verified">Verifier pinned at {verifier.commit.slice(0, 8)}</GlassBadge>
            <GlassBadge tone="amber">Pre-audit status disclosed</GlassBadge>
          </>
        }
        facts={[
          { value: "FIPS 204", label: "Standardized lattice signature scheme" },
          { value: "5,120", label: "Packed NTT slots checked onchain at every key registration" },
          { value: "3", label: "Registration guards before a key can control a vault" },
          { value: "0", label: "Backend paths that can move or redirect your funds" }
        ]}
        contents={[
          { href: "#scope", label: "Scope" },
          { href: "#guards", label: "Verifier guards" },
          { href: "#boundaries", label: "Backend boundaries" },
          { href: "#audit", label: "Audit and disclosure" }
        ]}
      >
        Qapitum is designed for defense in depth against both classical ECDSA key theft and cryptanalytically
        relevant quantum adversaries running Shor&apos;s algorithm over <code className="qp-code">secp256k1</code>.
      </PageOpening>

      <div className="qp-container">
        <Chapter
          id="scope"
          index="01"
          eyebrow="Scope"
          title="What Qapitum protects, and what it does not"
          intro="A security claim is only useful when its limits are explicit. This is where we draw the line."
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {[
              { tone: "ok" as const, tag: "Enforced by your vault", items: PROTECTED, Icon: Check },
              { tone: "gold" as const, tag: "Outside the vault's control", items: NOT_PROTECTED, Icon: Minus }
            ].map(({ tone, tag, items, Icon }) => (
              <div key={tag} className="qp-panel p-6 md:p-8">
                <StatusMark tone={tone}>{tag}</StatusMark>
                <ul className="mt-6 divide-y divide-line border-t border-line">
                  {items.map(([t, d]) => (
                    <li key={t} className="flex gap-4 py-4">
                      <Icon
                        aria-hidden="true"
                        className={`mt-[3px] w-4 h-4 shrink-0 ${tone === "ok" ? "text-ok" : "text-gold"}`}
                      />
                      <div>
                        <div className="text-[15px] text-fg">{t}</div>
                        <p className="mt-1 text-[14px] leading-relaxed text-fg-2">{d}</p>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Chapter>

        <Chapter
          id="guards"
          index="02"
          eyebrow="Verifier guards"
          title="Onchain ML-DSA-44 verifier registration guards"
          intro={
            <>
              Qapitum integrates the pinned{" "}
              <a
                href={`${verifier.repository}/tree/${verifier.commit}`}
                target="_blank"
                rel="noopener noreferrer"
                className="qp-link"
              >
                fireblocks-labs/evm-ml-dsa-verifier
              </a>{" "}
              NTT verifier and adds three registration invariants, enforced in both{" "}
              <code className="qp-code">@qapitum/crypto</code> and <code className="qp-code">PQVerifierAdapter.sol</code>.
            </>
          }
        >
          <div className="qp-panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line">
            {GUARDS.map((g, i) => (
              <article key={g.t} className="p-6 md:p-8">
                <div className="flex items-baseline justify-between gap-4">
                  <span className="font-mono text-[26px] md:text-[28px] leading-none tracking-[-0.03em] text-fg">
                    {g.glyph}
                  </span>
                  <span className="font-mono text-[12px] text-fg-3 tabular-nums">Guard 0{i + 1}</span>
                </div>
                <h3 className="mt-8 pt-6 border-t border-line text-[19px] leading-snug text-fg">{g.t}</h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-fg-2">{g.d}</p>
              </article>
            ))}
          </div>
        </Chapter>

        <Chapter
          id="boundaries"
          index="03"
          eyebrow="Backend boundaries"
          title="Non-custodial Supabase and relayer boundaries"
          intro="Supabase is only an optional encrypted backup store, chain indexer and relayer queue. Even a complete backend compromise cannot forge a signature or redirect a signed withdrawal."
        >
          <div className="qp-panel overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-line">
              {[
                { title: "The backend can", items: BACKEND_CAN, tone: "neutral" as const },
                { title: "The backend cannot", items: BACKEND_CANNOT, tone: "ok" as const }
              ].map((col) => (
                <div key={col.title} className="p-6 md:p-8">
                  <h3 className="text-[19px] text-fg">{col.title}</h3>
                  <ul className="mt-5 space-y-3.5">
                    {col.items.map((item) => (
                      <li key={item} className="flex gap-3.5 text-[14.5px] leading-relaxed text-fg-2">
                        <span
                          aria-hidden="true"
                          className={`mt-[9px] w-1.5 h-1.5 shrink-0 rounded-full ${col.tone === "ok" ? "bg-ok" : "bg-fg-3"}`}
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="px-6 md:px-8 py-4 border-t border-line bg-sunken text-[13.5px] text-fg-2">
              <code className="qp-code">FORCE ROW LEVEL SECURITY</code> isolates every user row, including from the
              table owner.
            </div>
          </div>
        </Chapter>

        <Chapter
          id="audit"
          index="04"
          eyebrow="Audit and disclosure"
          title="Audit status and coordinated vulnerability disclosure"
          intro={
            <>
              Qapitum <code className="qp-code">v0.1.0</code> has not completed an external third-party audit.
              Mainnet financial writes stay hard-disabled by <code className="qp-code">evaluateReleaseGates</code>{" "}
              until it does.
            </>
          }
        >
          <div className="space-y-6">
            <Ledger
              caption="Verification to date"
              rows={[
                {
                  label: "Foundry unit, fuzz and invariant tests",
                  value: "Vault, factory, adapters and fee accounting, including stateful invariant runs.",
                  status: <StatusMark tone="ok">Passing</StatusMark>
                },
                {
                  label: "Live Robinhood Chain fork",
                  value: "Deposit and exit roundtrip against the real USDG and Steakhouse USDG contracts.",
                  status: <StatusMark tone="ok">Passing</StatusMark>
                },
                {
                  label: "JS to Solidity interoperability",
                  value: "Signatures from @noble/post-quantum verified by the pinned onchain verifier.",
                  status: <StatusMark tone="ok">Passing</StatusMark>
                },
                {
                  label: "Row-Level Security tests",
                  value: "Backup store isolation and constraint checks on PGlite.",
                  status: <StatusMark tone="ok">Passing</StatusMark>
                },
                {
                  label: "External smart contract audit",
                  value: "Required before mainnet vault creation or deposits.",
                  status: <StatusMark tone="gold">Not started</StatusMark>
                },
                {
                  label: "External cryptographic review",
                  value: "Verifier arithmetic, pkBlob registration checks and the canonical encoding.",
                  status: <StatusMark tone="gold">Pending</StatusMark>
                }
              ]}
            />

            <div className="qp-theme-dark qp-instrument grid grid-cols-1 md:grid-cols-12 gap-8 p-6 md:p-10">
              <div className="md:col-span-7 space-y-3">
                <p className="qp-eyebrow">Responsible disclosure</p>
                <h3 className="text-[24px] md:text-[28px] leading-tight tracking-[-0.03em] text-fg">
                  Found something? Tell us privately first.
                </h3>
                <p className="text-[15px] leading-relaxed text-fg-2 max-w-[520px]">
                  Please do not open public issues for suspected vulnerabilities. Send the affected component, a
                  minimal reproduction and an impact assessment. We aim to acknowledge reports within 48 hours and
                  publish coordinated advisories once fixes are verified.
                </p>
              </div>
              <dl className="md:col-span-5 md:border-l border-line md:pl-8 space-y-5 self-center">
                <div>
                  <dt className="text-[12.5px] text-fg-3">Security contact</dt>
                  <dd className="mt-1">
                    <a href="mailto:security@qapitum.tech" className="qp-link text-[17px]">
                      security@qapitum.tech
                    </a>
                  </dd>
                </div>
                <div>
                  <dt className="text-[12.5px] text-fg-3">Policy</dt>
                  <dd className="mt-1 font-mono text-[14px] text-fg">SECURITY.md</dd>
                </div>
              </dl>
            </div>
          </div>
        </Chapter>

        <ContinueReading
          links={[
            { href: "/protocol", eyebrow: "Protocol", title: "Authorization payload and evidence" },
            { href: "/transparency", eyebrow: "Transparency", title: "Live data and mainnet release gates" }
          ]}
        />
      </div>
    </>
  );
}
