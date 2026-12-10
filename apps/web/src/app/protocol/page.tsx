import React from "react";
import Link from "next/link";
import { QAPITUM_UPSTREAM_PINS, ROBINHOOD_MAINNET_CONTRACTS, ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import { GlassBadge, HexDataPill } from "@qapitum/ui";
import { PageOpening } from "../../components/layout/PageOpening";
import { DisposableSignatureVerifier } from "../../components/protocol/DisposableSignatureVerifier";
import { Chapter, ContinueReading, FactStrip, Ledger, StatusMark } from "../../components/editorial/Editorial";
import { MEASURED_OPERATIONS, MLDSA44_SIZES, formatInt } from "@/lib/evidence";

const LAYERS = [
  {
    tone: "ok" as const,
    tag: "Enforced by Qapitum",
    title: "Authorization layer",
    body: "A non-upgradeable personal QapitumVault bound to your ML-DSA-44 public key. It holds lending shares directly, with no transferable wrapper token, and refuses every withdrawal or key rotation without a signature verified onchain.",
    specs: [
      ["Contract", "QapitumVault, CREATE2"],
      ["Signature", "ML-DSA-44, 2,420 B"],
      ["Key commitment", "20,545 B pkBlob"]
    ]
  },
  {
    tone: "accent" as const,
    tag: "External yield source",
    title: "Morpho lending layer",
    body: "USDG is supplied through MorphoAdapter into Steakhouse USDG, an ERC-4626 VaultV2, with exact single-operation allowances. Yield comes only from variable borrower interest, never from consensus staking.",
    specs: [
      ["Adapter", "MorphoAdapter"],
      ["Strategy", "Steakhouse USDG"],
      ["Allowance", "Exact, single operation"]
    ]
  },
  {
    tone: "gold" as const,
    tag: "Outside our scope",
    title: "Risks Qapitum does not cover",
    body: "Qapitum does not protect Morpho contracts, borrower liquidations, pool utilization liquidity, USDG issuer reserves, Robinhood Chain sequencer consensus, or tokens after withdrawal to an ordinary ECDSA wallet.",
    specs: [
      ["Market risk", "Variable, not guaranteed"],
      ["Liquidity", "Subject to utilization"],
      ["After exit", "Your wallet's security"]
    ]
  }
];

const PATH = [
  { t: "Your device", d: "Unlocks the encrypted ML-DSA-44 key in memory and signs a 320-byte, strategy-bound exit payload." },
  { t: "Your vault contract", d: "Verifies the lattice signature against the pinned pkBlob codehash, strategy, fee cap, recipient and nonce." },
  { t: "Steakhouse USDG on Morpho", d: "Redeems vault-owned ERC-4626 shares into USDG and settles the proceeds to the bound recipient." }
];

const WORDS: Array<{ offset: string; field: string; encoding: string; key?: boolean }> = [
  { offset: "0x000", field: "domain", encoding: "\"QAPITUM_PQ_AUTH_V1_MLDSA44\" padded, version 0x01" },
  { offset: "0x020", field: "chainId", encoding: "uint256 (Robinhood Chain 4663)" },
  { offset: "0x040", field: "verifyingVault", encoding: "address, 12 high zero bytes enforced" },
  { offset: "0x060", field: "fee | strategy | action", encoding: "uint16 feeBps << 168 | uint160 strategy << 8 | uint8 action", key: true },
  { offset: "0x080", field: "targetAddress", encoding: "USDG asset, vault factory, or new pkBlob" },
  { offset: "0x0a0", field: "primaryAmount", encoding: "exact gross assets, shares, or pkBlob codehash" },
  { offset: "0x0c0", field: "recipient", encoding: "bound payout destination or vault owner" },
  { offset: "0x0e0", field: "minOutput", encoding: "minimum net USDG after protocol and relayer fees" },
  { offset: "0x100", field: "nonce | deadline | feeCap", encoding: "uint64 nonce << 192 | uint64 deadline << 128 | uint128 cap", key: true },
  { offset: "0x120", field: "designatedRelayer", encoding: "0x0 permits any EVM gas payer" }
];

const ACTIONS = ["WITHDRAW_ASSETS", "REDEEM_SHARES", "ROTATE_PQ_KEY", "ENROLL_VAULT"];

const FEE_RULES = [
  {
    t: "Principal ceiling protection",
    d: (
      <>
        Burning <code className="qp-code">s</code> of <code className="qp-code">S</code> vault shares attributes
        principal via <code className="qp-code">mulDiv(costBasisAssets, s, S, Ceil)</code>, so integer rounding
        always favors your principal.
      </>
    )
  },
  {
    t: "High-water loss carryforward",
    d: (
      <>
        Partial redemptions during a drawdown record the deficit in{" "}
        <code className="qp-code">lossCarryforwardAssets</code>, which absorbs future gains dollar for dollar before
        any fee can apply.
      </>
    )
  },
  {
    t: "Independent exit guarantee",
    d: (
      <>
        <code className="qp-code">withdrawAssets</code> checks only the ML-DSA-44 signature against the pinned{" "}
        <code className="qp-code">pkBlobCodehash</code>, so any EVM account can pay gas to exit through the
        standalone CLI, even if the funding wallet or this website is gone.
      </>
    )
  }
];

function Unit({ children }: { children: React.ReactNode }) {
  return <span className="qp-figure-unit">{children}</span>;
}

export default function ProtocolPage() {
  const verifier = QAPITUM_UPSTREAM_PINS.fireblocksMldsaVerifier;
  const maxGas = Math.max(...MEASURED_OPERATIONS.map((o) => o.gas));

  return (
    <>
      <PageOpening
        eyebrow="Protocol specification v0.2.0"
        title={
          <>
            Every exit answers
            <br />
            <span className="hero-title-accent">to your key alone.</span>
          </>
        }
        art="lattice"
        badges={<GlassBadge tone="mainnet">Robinhood Chain · 4663</GlassBadge>}
        facts={[
          {
            value: (
              <>
                {formatInt(MLDSA44_SIZES.signatureBytes)}
                <Unit>B</Unit>
              </>
            ),
            label: "ML-DSA-44 signature verified onchain before any asset exits"
          },
          {
            value: (
              <>
                {MLDSA44_SIZES.payloadBytes}
                <Unit>B</Unit>
              </>
            ),
            label: "Canonical payload binding strategy, fee, recipient and nonce"
          },
          { value: "0", label: "Admin keys, upgrade paths or ECDSA withdrawal bypasses" },
          {
            value: (
              <>
                0<Unit>bps</Unit>
              </>
            ),
            label: "Protocol fee by default",
            note: "Immutable 10% cap, net realized yield only"
          }
        ]}
        contents={[
          { href: "#architecture", label: "Architecture" },
          { href: "#payload", label: "Authorization payload" },
          { href: "#fees", label: "Fee policy" },
          { href: "#verifier", label: "Live verifier" },
          { href: "#evidence", label: "Evidence" }
        ]}
      >
        Qapitum places each depositor in a deterministic <code className="qp-code">CREATE2</code> personal vault
        that supplies USDG to a verified ERC-4626 lending market on Robinhood Chain. Moving assets out requires a
        NIST FIPS 204 ML-DSA-44 signature, verified onchain, every time.
      </PageOpening>

      <div className="qp-container">
        <Chapter
          id="architecture"
          index="01"
          eyebrow="Architecture"
          title="Separation of authorization and yield mechanics"
          intro="Exit authorization and yield generation are deliberately kept apart, so you can verify each risk domain on its own terms."
        >
          <div className="qp-panel grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-line">
            {LAYERS.map((l) => (
              <article key={l.title} className="flex flex-col p-6 md:p-8">
                <StatusMark tone={l.tone}>{l.tag}</StatusMark>
                <h3 className="mt-6 text-[21px] leading-tight tracking-[-0.02em] text-fg">{l.title}</h3>
                <p className="mt-3 text-[14.5px] leading-relaxed text-fg-2">{l.body}</p>
                <dl className="mt-auto pt-8">
                  <div className="border-t border-line pt-4 space-y-2.5">
                    {l.specs.map(([k, v]) => (
                      <div key={k} className="flex items-baseline justify-between gap-4 text-[13px]">
                        <dt className="text-fg-3">{k}</dt>
                        <dd className="text-fg text-right">{v}</dd>
                      </div>
                    ))}
                  </div>
                </dl>
              </article>
            ))}
          </div>

          <figure className="mt-6 qp-panel p-6 md:p-8">
            <figcaption className="flex flex-wrap items-baseline justify-between gap-3 mb-8">
              <span className="qp-eyebrow">Withdrawal path</span>
              <span className="text-[13px] text-fg-3">
                Deposits use exact allowances. Every exit requires a valid ML-DSA-44 signature.
              </span>
            </figcaption>
            <ol className="relative grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-10">
              <span aria-hidden="true" className="hidden md:block absolute left-0 right-0 top-[7px] h-px bg-line-strong" />
              <span aria-hidden="true" className="md:hidden absolute top-0 bottom-0 left-[7px] w-px bg-line-strong" />
              {PATH.map((p, i) => (
                <li key={p.t} className="relative pl-9 md:pl-0">
                  <span
                    aria-hidden="true"
                    className={`absolute left-0 top-0 md:static block w-[15px] h-[15px] rounded-full border ${
                      i === 1 ? "border-fg bg-fg" : "border-fg-3 bg-surface"
                    }`}
                  />
                  <div className="md:mt-6 font-mono text-[12px] text-fg-3 tabular-nums">0{i + 1}</div>
                  <div className="mt-1.5 text-[17px] text-fg">{p.t}</div>
                  <p className="mt-2 text-[14px] leading-relaxed text-fg-2 max-w-[340px]">{p.d}</p>
                </li>
              ))}
            </ol>
          </figure>
        </Chapter>

        <Chapter
          id="payload"
          index="02"
          eyebrow="Authorization payload"
          title="Canonical 320-byte post-quantum authorization payload"
          intro="Qapitum never signs malleable strings. Every privileged operation signs ten fixed 32-byte big-endian words that commit to the protocol version, chain, vault, operation, exact asset and strategy, fee bounds, recipient, nonce and deadline."
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-8">
            <div className="lg:col-span-4 space-y-0 divide-y divide-line border-y border-line self-start">
              {[
                {
                  t: "Domain separated",
                  d: "Word 0 carries a fixed domain tag and version, so a signature cannot be replayed into another protocol or a future encoding."
                },
                {
                  t: "Strategy and fee bound",
                  d: "Word 3 commits the exact strategy contract and protocol fee in basis points. Changing either invalidates the signature."
                },
                {
                  t: "Single use, time limited",
                  d: "Word 8 packs a sequential nonce and deadline with the relayer fee cap, so each signature authorizes one exit before it expires."
                }
              ].map((n) => (
                <div key={n.t} className="py-5">
                  <div className="text-[15.5px] text-fg">{n.t}</div>
                  <p className="mt-1.5 text-[14px] leading-relaxed text-fg-2">{n.d}</p>
                </div>
              ))}
              <div className="py-5">
                <div className="text-[13px] text-fg-3">Action codes in Word 3</div>
                <ol className="mt-2.5 space-y-1.5 font-mono text-[12.5px] text-fg-2">
                  {ACTIONS.map((a, i) => (
                    <li key={a} className="flex gap-3">
                      <span className="text-fg-3 tabular-nums">{i + 1}</span>
                      {a}
                    </li>
                  ))}
                </ol>
              </div>
            </div>

            <figure className="lg:col-span-8 qp-theme-dark qp-instrument overflow-hidden">
              <figcaption className="flex flex-wrap items-center justify-between gap-3 px-5 md:px-7 pt-5 md:pt-6">
                <span className="font-mono text-[12.5px] text-fg-2">Signed message layout</span>
                <span className="font-mono text-[12px] text-fg-3">320 bytes · 10 words · big-endian</span>
              </figcaption>
              <div aria-hidden="true" className="flex gap-1 px-5 md:px-7 pt-4 pb-5 md:pb-6">
                {WORDS.map((w) => (
                  <span key={w.offset} className={`h-1 flex-1 rounded-full ${w.key ? "bg-gold" : "bg-line-strong"}`} />
                ))}
              </div>
              <div className="overflow-x-auto border-t border-line">
                <table className="w-full min-w-[620px] text-left font-mono text-[12.5px]">
                  <caption className="sr-only">Canonical 320-byte authorization payload, one row per 32-byte word</caption>
                  <thead>
                    <tr className="text-fg-3 text-[11.5px]">
                      <th scope="col" className="py-3 pl-5 md:pl-7 pr-3 font-normal">Word</th>
                      <th scope="col" className="py-3 px-3 font-normal">Offset</th>
                      <th scope="col" className="py-3 px-3 font-normal">Field</th>
                      <th scope="col" className="py-3 pl-3 pr-5 md:pr-7 font-normal">Encoding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {WORDS.map((w, i) => (
                      <tr key={w.offset} className={w.key ? "bg-gold-soft/60" : undefined}>
                        <td className={`py-3 pl-5 md:pl-7 pr-3 tabular-nums ${w.key ? "text-gold" : "text-fg-3"}`}>
                          {String(i).padStart(2, "0")}
                        </td>
                        <td className="py-3 px-3 text-fg-3 tabular-nums">{w.offset}</td>
                        <td className="py-3 px-3 text-fg whitespace-nowrap">{w.field}</td>
                        <td className="py-3 pl-3 pr-5 md:pr-7 text-fg-2">{w.encoding}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </figure>
          </div>
        </Chapter>

        <Chapter
          id="fees"
          index="03"
          eyebrow="Fee policy"
          title="Cost-basis principal protection and 3% realized-yield burn"
          intro={
            <>
              Direct ERC-4626 USDG staking and all principal deposits/withdrawals incur{" "}
              <code className="qp-code">0 bps</code>. Personal <code className="qp-code">QapitumVault</code> contracts
              apply <code className="qp-code">300 bps</code> (<code className="qp-code">3.00%</code>) strictly on net
              positive realized yield and burn it directly to{" "}
              <code className="qp-code">0x000000000000000000000000000000000000dEaD</code>.
            </>
          }
        >
          <FactStrip
            facts={[
              { value: <>300<Unit>bps</Unit></>, label: "Personal vault yield fee", note: "3.00% burned to 0x...dEaD" },
              { value: "0.00%", label: "Direct staking & principal", note: "Zero entry or principal fee" },
              { value: "10.00%", label: "Immutable hard cap", note: "MAX_FEE_BPS = 1000 ceiling" },
              { value: "Ceil", label: "Rounding direction", note: "Always in favor of principal" }
            ]}
          />
          <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-10 md:gap-8">
            {FEE_RULES.map((r, i) => (
              <div key={r.t}>
                <div className="font-mono text-[12px] text-fg-3 tabular-nums">Rule 0{i + 1}</div>
                <h3 className="mt-3 text-[19px] leading-snug text-fg">{r.t}</h3>
                <p className="mt-2.5 text-[14.5px] leading-relaxed text-fg-2">{r.d}</p>
              </div>
            ))}
          </div>
        </Chapter>

        <Chapter
          id="verifier"
          index="04"
          eyebrow="Live verifier"
          title="Sign and verify a payload in your browser"
          intro="Run the same ML-DSA-44 code path the vault relies on, with a disposable key that is zeroized right after signing. Your personal vault keys are never touched here."
        >
          <DisposableSignatureVerifier />
        </Chapter>

        <Chapter
          id="evidence"
          index="05"
          eyebrow="Evidence"
          title="Technical evidence, verified contracts and measured gas"
          intro={
            <>
              Every external address links to the public explorer. Every gas figure is measured on the Cancun EVM
              across automated invariant and Robinhood Chain fork verification suites.
            </>
          }
        >
          <div className="space-y-6">
            <Ledger
              caption="Network & integration status"
              rows={[
                {
                  label: "Robinhood Chain Mainnet",
                  sub: "Chain ID 4663",
                  value: "Live USDG yield staking and real-time Steakhouse USDG telemetry active.",
                  status: <StatusMark tone="ok">Active</StatusMark>
                },
                {
                  label: "Steakhouse USDG ERC-4626 Pool",
                  sub: "0xBeEf...09dd",
                  value: "Permissionless ERC-4626 supply and instant redemption with 0x0 gate configuration.",
                  status: <StatusMark tone="ok">Verified</StatusMark>
                },
                {
                  label: "Post-Quantum Verifier Core",
                  sub: "Cancun EVM · EIP-170 compliant",
                  value: "24,032-byte MLDSA44Verifier and 20,545-byte NTT pkBlob commitment verified end to end.",
                  status: <StatusMark tone="ok">Verified</StatusMark>
                }
              ]}
            />

            <Ledger
              caption="Deployed Qapitum contracts on Robinhood Chain (4663)"
              rows={[
                {
                  label: "QapitumVaultFactory",
                  sub: "CREATE2 personal vaults · 300 bps burned to 0x...dEaD",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}
                      headChars={10}
                      tailChars={8}
                      href={`https://robinhoodchain.blockscout.com/address/${ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>
                },
                {
                  label: "PQVerifierAdapter & MLDSA44Verifier",
                  sub: "NIST FIPS 204 ML-DSA-44 Cancun EVM verifier suite",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.pqVerifierAdapter}
                      headChars={10}
                      tailChars={8}
                      href={`https://robinhoodchain.blockscout.com/address/${ROBINHOOD_MAINNET_CONTRACTS.pqVerifierAdapter}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>
                },
                {
                  label: "MorphoAdapter",
                  sub: "Stateless Steakhouse USDG ERC-4626 adapter",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.morphoAdapter}
                      headChars={10}
                      tailChars={8}
                      href={`https://robinhoodchain.blockscout.com/address/${ROBINHOOD_MAINNET_CONTRACTS.morphoAdapter}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>
                }
              ]}
            />

            <Ledger
              caption="External contracts and pinned dependencies"
              rows={[
                {
                  label: "Global Dollar (USDG)",
                  sub: "ERC-20 · 6 decimals · Chain 4663",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_EXTERNAL.usdg.address}
                      headChars={10}
                      tailChars={8}
                      href={ROBINHOOD_MAINNET_EXTERNAL.usdg.explorerUrl}
                    />
                  ),
                  status: <StatusMark tone="ok">Verified</StatusMark>
                },
                {
                  label: "Steakhouse USDG",
                  sub: "Morpho VaultV2 · ERC-4626 · Chain 4663",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address}
                      headChars={10}
                      tailChars={8}
                      href={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl}
                    />
                  ),
                  status: <StatusMark tone="ok">Verified</StatusMark>
                },
                {
                  label: "ML-DSA-44 verifier",
                  sub: "MIT · Z3 and Lean arithmetic proofs",
                  value: (
                    <a
                      href={`${verifier.repository}/tree/${verifier.commit}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="qp-link font-mono text-[13px]"
                    >
                      fireblocks-labs/evm-ml-dsa-verifier@{verifier.commit.slice(0, 8)}
                    </a>
                  ),
                  status: <StatusMark tone="ok">Pinned</StatusMark>
                }
              ]}
            />

            <div className="qp-panel p-6 md:p-8">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <span className="qp-eyebrow">Scheme: pure NIST FIPS 204 ML-DSA-44, empty context</span>
                <Link href="/lab" className="qp-link text-[13.5px]">
                  Open the crypto lab
                </Link>
              </div>
              <FactStrip
                className="mt-6"
                facts={[
                  { value: <>{formatInt(MLDSA44_SIZES.publicKeyBytes)}<Unit>B</Unit></>, label: "Public key" },
                  { value: <>{formatInt(MLDSA44_SIZES.pkBlobBytes)}<Unit>B</Unit></>, label: "NTT pkBlob stored onchain" },
                  { value: <>{formatInt(MLDSA44_SIZES.signatureBytes)}<Unit>B</Unit></>, label: "Signature per exit" },
                  { value: <>{MLDSA44_SIZES.payloadBytes}<Unit>B</Unit></>, label: "Signed payload" }
                ]}
              />
            </div>

            <figure className="qp-panel overflow-hidden">
              <figcaption className="flex flex-wrap items-baseline justify-between gap-3 px-5 md:px-7 py-3.5 border-b border-line bg-sunken">
                <span className="qp-eyebrow">Measured gas per operation, Cancun EVM</span>
                <span className="text-[12.5px] text-fg-3">Key publication and vault creation are one time</span>
              </figcaption>
              <ul className="divide-y divide-line">
                {MEASURED_OPERATIONS.map((o) => (
                  <li key={o.call} className="grid grid-cols-12 gap-x-4 gap-y-2 px-5 md:px-7 py-4 items-center">
                    <div className="col-span-12 md:col-span-4">
                      <div className="text-[15px] text-fg">{o.name}</div>
                      <div className="mt-0.5 text-[12.5px] text-fg-3">
                        <code className="font-mono">{o.call}</code> · {o.detail}
                      </div>
                    </div>
                    <div className="col-span-8 md:col-span-6" aria-hidden="true">
                      <div className="h-1.5 rounded-full bg-sunken overflow-hidden">
                        <div
                          className={`h-full rounded-full ${o.call === "withdrawAssets" ? "bg-accent" : "bg-fg-3/60"}`}
                          style={{ width: `${Math.max(3, (o.gas / maxGas) * 100)}%` }}
                        />
                      </div>
                    </div>
                    <div className="col-span-4 md:col-span-2 text-right font-mono text-[13.5px] tabular-nums text-fg">
                      {formatInt(o.gas)}
                    </div>
                  </li>
                ))}
              </ul>
            </figure>
          </div>
        </Chapter>

        <ContinueReading
          links={[
            { href: "/security", eyebrow: "Security model", title: "Threat model and verifier controls" },
            { href: "/transparency", eyebrow: "Transparency", title: "Live Robinhood Chain data and bytecode" }
          ]}
        />
      </div>
    </>
  );
}
