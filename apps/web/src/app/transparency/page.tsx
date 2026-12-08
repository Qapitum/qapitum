"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import {
  evaluateReleaseGates,
  QAPITUM_UPSTREAM_PINS,
  robinhoodMainnetChain,
  robinhoodTestnetChain,
  ROBINHOOD_MAINNET_EXTERNAL
} from "@qapitum/config";
import { GlassBadge, HexDataPill } from "@qapitum/ui";
import { useQapitumApp } from "@/context/QapitumAppContext";
import { PageOpening } from "@/components/layout/PageOpening";
import { Chapter, ContinueReading, Ledger, StatusMark } from "@/components/editorial/Editorial";
import { EIP170_RUNTIME_LIMIT_BYTES, MEASURED_CONTRACTS, formatInt } from "@/lib/evidence";

function Unit({ children }: { children: React.ReactNode }) {
  return <span className="qp-figure-unit">{children}</span>;
}

function utcTime(iso: string): string {
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? iso : `${t.toISOString().slice(11, 19)} UTC`;
}

function millions(formatted: string): string {
  return `$${(Number(formatted) / 1e6).toFixed(2)}`;
}

export default function TransparencyPage() {
  const { liveTelemetry, telemetryLoading } = useQapitumApp();
  const mainnetGates = evaluateReleaseGates({ environment: "mainnet" });
  const explorerBase = robinhoodMainnetChain.blockExplorers.default.url;
  const pending = telemetryLoading ? "Syncing" : "Offline";

  const gates = [
    {
      title: "External Robinhood Chain and Morpho integration verified",
      passed: mainnetGates.externalIntegrationVerified,
      evidence:
        "USDG (0x5fc5...d168) and Steakhouse USDG (0xBeEf...09dd) verified live on chain 4663, with a passing Foundry fork roundtrip."
    },
    {
      title: "Pinned Fireblocks Labs MLDSA44Verifier interoperability",
      passed: true,
      evidence: `Commit ${QAPITUM_UPSTREAM_PINS.fireblocksMldsaVerifier.commit.slice(0, 12)} verified against @noble/post-quantum@${QAPITUM_UPSTREAM_PINS.noblePostQuantum.version} in a live Anvil EVM test.`
    },
    {
      title: "Independent smart contract security audit",
      passed: mainnetGates.independentSecurityAuditComplete,
      evidence: "Required before mainnet vault creation or USDG deposits can unlock."
    },
    {
      title: "Independent post-quantum cryptographic review",
      passed: mainnetGates.cryptographicReviewComplete,
      evidence: "External review of verifier assembly arithmetic, pkBlob registration checks and the canonical 320-byte encoding."
    }
  ];
  const passedCount = gates.filter((g) => g.passed).length;

  const liveStatus = liveTelemetry ? (
    <StatusMark tone="ok">Live</StatusMark>
  ) : telemetryLoading ? (
    <StatusMark tone="neutral">Reading</StatusMark>
  ) : (
    <StatusMark tone="gold">RPC unreachable</StatusMark>
  );

  const readout: Array<[string, string]> = [
    ["Network", `${robinhoodMainnetChain.name} · ${robinhoodMainnetChain.id}`],
    ["Block", liveTelemetry ? `#${formatInt(Number(liveTelemetry.blockNumber))}` : pending],
    [
      "Read at",
      liveTelemetry ? utcTime(liveTelemetry.fetchedAt) : pending
    ],
    ["Strategy", liveTelemetry ? liveTelemetry.vaultSymbol : "Steakhouse USDG"],
    ["Share price", liveTelemetry ? `${liveTelemetry.sharePriceUsdg.toFixed(6)} USDG` : pending]
  ];

  return (
    <>
      <PageOpening
        eyebrow="Transparency"
        title={
          <>
            Live data.
            <br />
            <span className="hero-title-accent">Honest gates.</span>
          </>
        }
        badges={
          <>
            <GlassBadge tone="verified">Onchain verifiable</GlassBadge>
            <GlassBadge tone="amber">Zero fabricated metrics</GlassBadge>
          </>
        }
        aside={
          <div className="qp-panel overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-line">
              <span className="qp-eyebrow">Onchain readout</span>
              {liveStatus}
            </div>
            <dl className="divide-y divide-line">
              {readout.map(([k, v]) => (
                <div key={k} className="flex items-baseline justify-between gap-4 px-5 py-3 text-[13.5px]">
                  <dt className="text-fg-3">{k}</dt>
                  <dd className="font-mono text-[12.5px] text-fg text-right tabular-nums">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        }
        facts={[
          {
            value: liveTelemetry ? (
              <>
                {millions(liveTelemetry.totalAssetsFormatted)}
                <Unit>M</Unit>
              </>
            ) : (
              pending
            ),
            label: "Steakhouse USDG total assets",
            note: "Morpho VaultV2 totalAssets()"
          },
          {
            value: liveTelemetry ? (
              <>
                {millions(liveTelemetry.instantLiquidityFormatted)}
                <Unit>M</Unit>
              </>
            ) : (
              pending
            ),
            label: "Instant withdrawable liquidity",
            note: "USDG balance in Morpho Core"
          },
          {
            value:
              liveTelemetry && liveTelemetry.netApyPercent !== null ? `${liveTelemetry.netApyPercent.toFixed(2)}%` : "Variable",
            label: "Observed net APY",
            note: "Live Morpho telemetry, never guaranteed"
          },
          {
            value: "$0.00",
            label: "Qapitum mainnet TVL",
            note: "Mainnet vaults are not deployed yet"
          }
        ]}
        contents={[
          { href: "#gates", label: "Release gates" },
          { href: "#contracts", label: "Verified contracts" },
          { href: "#bytecode", label: "Bytecode and gas" }
        ]}
      >
        Market data read directly from Robinhood Chain (<code className="qp-code">{robinhoodMainnetChain.id}</code>),
        verified contract addresses, measured bytecode, and the checklist that keeps mainnet deposits locked until it
        is complete.
      </PageOpening>

      <div className="qp-container">
        <Chapter
          id="gates"
          index="01"
          eyebrow="Release gates"
          title="Mainnet financial write release gates"
          intro={
            <>
              Mainnet vault creation and USDG deposits unlock only when every gate passes. The check runs in code
              through <code className="qp-code">evaluateReleaseGates</code>, not on a promise.
            </>
          }
        >
          <div className="qp-panel overflow-hidden">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 p-6 md:p-8 border-b border-line">
              <div className="md:col-span-5">
                <div className="qp-figure text-fg">
                  {passedCount}
                  <span className="qp-figure-unit !ml-[0.4em]">of {gates.length}</span>
                </div>
                <div className="mt-2 text-[14px] text-fg-2">Release gates passed</div>
              </div>
              <div className="md:col-span-7 flex flex-col justify-end gap-4">
                <div aria-hidden="true" className="flex gap-1.5">
                  {gates.map((g) => (
                    <span key={g.title} className={`h-1.5 flex-1 rounded-full ${g.passed ? "bg-ok" : "bg-line-strong"}`} />
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {mainnetGates.financialWritesPermitted ? (
                    <StatusMark tone="ok">Mainnet writes permitted</StatusMark>
                  ) : (
                    <StatusMark tone="gold">Mainnet writes locked</StatusMark>
                  )}
                  <code className="font-mono text-[12.5px] text-fg-3">
                    financialWritesPermitted = {String(mainnetGates.financialWritesPermitted)}
                  </code>
                </div>
              </div>
            </div>
            <ol className="divide-y divide-line">
              {gates.map((g, i) => (
                <li key={g.title} className="grid grid-cols-12 gap-x-4 gap-y-2 px-6 md:px-8 py-5">
                  <span className="col-span-2 md:col-span-1 font-mono text-[12.5px] text-fg-3 tabular-nums pt-0.5">
                    0{i + 1}
                  </span>
                  <div className="col-span-10 md:col-span-8">
                    <div className="text-[15.5px] text-fg">{g.title}</div>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">{g.evidence}</p>
                  </div>
                  <div className="col-span-10 col-start-3 md:col-span-3 md:col-start-auto md:text-right">
                    {g.passed ? (
                      <StatusMark tone="ok">Passed</StatusMark>
                    ) : (
                      <StatusMark tone="gold">Pending pre-mainnet</StatusMark>
                    )}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </Chapter>

        <Chapter
          id="contracts"
          index="02"
          eyebrow="Verified contracts"
          title={`Verified external contracts on Robinhood Chain (${robinhoodMainnetChain.id})`}
          intro="The contracts Qapitum integrates with, each linked to the public explorer, plus the RPC endpoints the app reads from."
        >
          <div className="space-y-6">
            <Ledger
              caption="Integrated contracts"
              rows={[
                {
                  label: "Global Dollar (USDG)",
                  sub: "ERC-20 · 6 decimals",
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
                  sub: "steakUSDG · Morpho VaultV2",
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
                  label: "Morpho Blue Core",
                  sub: "Singleton",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_EXTERNAL.morphoCore.address}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_EXTERNAL.morphoCore.address}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Verified</StatusMark>
                }
              ]}
            />
            <Ledger
              caption="Network endpoints"
              rows={[
                {
                  label: "Robinhood Chain Mainnet",
                  sub: `Chain ID ${robinhoodMainnetChain.id}`,
                  value: <span className="font-mono text-[13px] break-all">{robinhoodMainnetChain.rpcUrls.default.http[0]}</span>,
                  status: <StatusMark tone="gold">Read only</StatusMark>
                },
                {
                  label: "Robinhood Chain Testnet",
                  sub: `Chain ID ${robinhoodTestnetChain.id}`,
                  value: <span className="font-mono text-[13px] break-all">{robinhoodTestnetChain.rpcUrls.default.http[0]}</span>,
                  status: <StatusMark tone="neutral">Awaiting deployment</StatusMark>
                }
              ]}
            />
          </div>
        </Chapter>

        <Chapter
          id="bytecode"
          index="03"
          eyebrow="Bytecode and gas"
          title="Measured contract bytecode and deployment gas"
          intro={
            <>
              Compiled with <code className="qp-code">solc 0.8.28</code> for the Cancun EVM. Bars show runtime size
              against the EIP-170 ceiling of {formatInt(EIP170_RUNTIME_LIMIT_BYTES)} bytes.
            </>
          }
        >
          <figure className="qp-panel overflow-hidden">
            <div className="hidden md:grid grid-cols-12 gap-4 px-7 py-3.5 border-b border-line bg-sunken qp-eyebrow">
              <span className="col-span-4">Contract</span>
              <span className="col-span-5">Runtime size</span>
              <span className="col-span-3 text-right">Deploy gas</span>
            </div>
            <ul className="divide-y divide-line">
              {MEASURED_CONTRACTS.map((c) => (
                <li key={c.name} className="grid grid-cols-12 gap-x-4 gap-y-3 px-5 md:px-7 py-5 items-center">
                  <div className="col-span-12 md:col-span-4">
                    <div className="text-[15px] text-fg">
                      <code className="font-mono text-[14px]">{c.name}</code>
                      <span className="ml-2 text-[12.5px] text-fg-3">{c.detail}</span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-fg-3">{c.role}</p>
                  </div>
                  <div className="col-span-8 md:col-span-5 flex items-center gap-4">
                    <div aria-hidden="true" className="flex-1 h-1.5 rounded-full bg-sunken overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{ width: `${(c.runtimeBytes / EIP170_RUNTIME_LIMIT_BYTES) * 100}%` }}
                      />
                    </div>
                    <span className="w-[76px] text-right font-mono text-[13px] tabular-nums text-fg">
                      {formatInt(c.runtimeBytes)} B
                    </span>
                  </div>
                  <div className="col-span-4 md:col-span-3 text-right font-mono text-[13.5px] tabular-nums text-fg">
                    {formatInt(c.deployGas)}
                  </div>
                </li>
              ))}
            </ul>
            <figcaption className="flex flex-wrap items-center justify-between gap-3 px-5 md:px-7 py-4 border-t border-line bg-sunken text-[13px] text-fg-3">
              <span>
                Reproduce with <code className="qp-code">forge test</code> gas reporting and{" "}
                <code className="qp-code">pnpm test:interop</code>. Vault deploy gas includes the enrollment proof.
              </span>
              <a
                href={explorerBase}
                target="_blank"
                rel="noopener noreferrer"
                className="qp-link inline-flex items-center gap-1 text-[13px]"
              >
                Robinhood Chain explorer
                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </figcaption>
          </figure>
        </Chapter>

        <ContinueReading
          links={[
            { href: "/protocol", eyebrow: "Protocol", title: "Authorization payload and evidence" },
            { href: "/security", eyebrow: "Security model", title: "Threat model and verifier controls" }
          ]}
        />
      </div>
    </>
  );
}
