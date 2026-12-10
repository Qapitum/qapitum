"use client";

import React from "react";
import { ArrowUpRight } from "lucide-react";
import {
  QAPITUM_UPSTREAM_PINS,
  robinhoodMainnetChain,
  ROBINHOOD_MAINNET_CONTRACTS,
  ROBINHOOD_MAINNET_EXTERNAL,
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
  const explorerBase = robinhoodMainnetChain.blockExplorers.default.url;
  const pending = telemetryLoading ? "Syncing" : "Offline";

  const pillars = [
    {
      title: "Robinhood Chain (4663) & Morpho VaultV2 live integration",
      evidence:
        "USDG (0x5fc5...d168) and Steakhouse USDG (0xBeEf...09dd) verified live on Chain ID 4663 with permissionless 0x0 gates.",
    },
    {
      title: "Pinned Fireblocks Labs MLDSA44Verifier arithmetic",
      evidence: `Commit ${QAPITUM_UPSTREAM_PINS.fireblocksMldsaVerifier.commit.slice(0, 12)} verified against @noble/post-quantum@${QAPITUM_UPSTREAM_PINS.noblePostQuantum.version} with Z3 and Lean arithmetic proofs.`,
    },
    {
      title: "Exact single-operation ERC-20 allowances",
      evidence:
        "Zero unlimited token approvals: every staking deposit approves only the exact USDG amount supplied in that operation.",
    },
    {
      title: "Non-custodial exit & onchain yield burn",
      evidence:
        "0.00% fee on direct ERC-4626 stakes and 0.00% on principal; 3.00% (300 bps) fee on personal-vault realized yield burned directly to 0x...dEaD.",
    },
  ];

  const liveStatus = liveTelemetry ? (
    <StatusMark tone="ok">Live</StatusMark>
  ) : telemetryLoading ? (
    <StatusMark tone="neutral">Reading</StatusMark>
  ) : (
    <StatusMark tone="gold">RPC unreachable</StatusMark>
  );

  const readout: Array<[string, string]> = [
    ["Network", `${robinhoodMainnetChain.name} · ${robinhoodMainnetChain.id}`],
    [
      "Block",
      liveTelemetry && liveTelemetry.blockNumber > 0n
        ? `#${formatInt(Number(liveTelemetry.blockNumber))}`
        : pending,
    ],
    ["Read at", liveTelemetry ? utcTime(liveTelemetry.fetchedAt) : pending],
    ["Strategy", liveTelemetry ? liveTelemetry.vaultSymbol : "Steakhouse USDG"],
    [
      "Share price",
      liveTelemetry ? `${liveTelemetry.sharePriceUsdg.toFixed(6)} USDG` : pending,
    ],
  ];

  return (
    <>
      <PageOpening
        eyebrow="Transparency"
        title={
          <>
            Live data.
            <br />
            <span className="hero-title-accent">Open verification.</span>
          </>
        }
        badges={
          <>
            <GlassBadge tone="mainnet">Robinhood Chain · 4663</GlassBadge>
            <GlassBadge tone="verified">Onchain Verifiable</GlassBadge>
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
                <div
                  key={k}
                  className="flex items-baseline justify-between gap-4 px-5 py-3 text-[13.5px]"
                >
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
            note: "Morpho VaultV2 totalAssets()",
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
            note: "USDG balance in Morpho Core",
          },
          {
            value:
              liveTelemetry && liveTelemetry.netApyPercent !== null
                ? `${liveTelemetry.netApyPercent.toFixed(2)}%`
                : "Variable",
            label: "Observed net APY",
            note: "Live Morpho telemetry, variable rate",
          },
          {
            value: "0.00%",
            label: "Direct staking fee",
            note: "Zero entry or exit fee",
          },
        ]}
        contents={[
          { href: "#pillars", label: "Protocol guarantees" },
          { href: "#contracts", label: "Verified contracts" },
          { href: "#bytecode", label: "Bytecode and gas" },
        ]}
      >
        Market data read directly from Robinhood Chain (
        <code className="qp-code">{robinhoodMainnetChain.id}</code>), verified contract addresses,
        and measured Cancun EVM bytecode sizes across the protocol suite.
      </PageOpening>

      <div className="qp-container">
        <Chapter
          id="pillars"
          index="01"
          eyebrow="Protocol guarantees"
          title="Onchain invariants and production architecture"
          intro="Every custody, allowance, and post-quantum verification invariant is enforced directly in immutable smart-contract code."
        >
          <div className="qp-panel overflow-hidden">
            <ol className="divide-y divide-line">
              {pillars.map((p, i) => (
                <li key={p.title} className="grid grid-cols-12 gap-x-4 gap-y-2 px-6 md:px-8 py-5">
                  <span className="col-span-2 md:col-span-1 font-mono text-[12.5px] text-fg-3 tabular-nums pt-0.5">
                    0{i + 1}
                  </span>
                  <div className="col-span-10 md:col-span-8">
                    <div className="text-[15.5px] text-fg">{p.title}</div>
                    <p className="mt-1 text-[13.5px] leading-relaxed text-fg-2">{p.evidence}</p>
                  </div>
                  <div className="col-span-10 col-start-3 md:col-span-3 md:col-start-auto md:text-right">
                    <StatusMark tone="ok">Active</StatusMark>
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
          title={`Verified contracts on Robinhood Chain (${robinhoodMainnetChain.id})`}
          intro="The production contracts Qapitum integrates with on Robinhood Chain, each linked to Blockscout."
        >
          <div className="space-y-6">
            <Ledger
              caption="Deployed Qapitum protocol contracts"
              rows={[
                {
                  label: "QapitumVaultFactory",
                  sub: "CREATE2 personal vault factory · 300 bps yield burn",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>,
                },
                {
                  label: "PQVerifierAdapter",
                  sub: "ML-DSA-44 pkBlob & signature adapter",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.pqVerifierAdapter}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.pqVerifierAdapter}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>,
                },
                {
                  label: "MLDSA44Verifier",
                  sub: "NIST FIPS 204 Cancun EVM verifier (24,032 B)",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.mldsa44Verifier}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.mldsa44Verifier}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>,
                },
                {
                  label: "MorphoAdapter",
                  sub: "Stateless Steakhouse USDG ERC-4626 adapter",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.morphoAdapter}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.morphoAdapter}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>,
                },
                {
                  label: "Keccak-f[1600] Helper",
                  sub: "Pinned f1600_170 runtime (21,622 B)",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.f1600Helper}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.f1600Helper}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Live</StatusMark>,
                },
                {
                  label: "Realized Yield Burn Sink",
                  sub: "Immutable 3.00% (300 bps) net yield burn address",
                  value: (
                    <HexDataPill
                      value={ROBINHOOD_MAINNET_CONTRACTS.burnFeeRecipient}
                      headChars={10}
                      tailChars={8}
                      href={`${explorerBase}/address/${ROBINHOOD_MAINNET_CONTRACTS.burnFeeRecipient}`}
                    />
                  ),
                  status: <StatusMark tone="ok">Immutable</StatusMark>,
                },
              ]}
            />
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
                  status: <StatusMark tone="ok">Verified</StatusMark>,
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
                  status: <StatusMark tone="ok">Verified</StatusMark>,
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
                  status: <StatusMark tone="ok">Verified</StatusMark>,
                },
              ]}
            />
            <Ledger
              caption="Network RPC endpoint"
              rows={[
                {
                  label: "Robinhood Chain Mainnet",
                  sub: `Chain ID ${robinhoodMainnetChain.id}`,
                  value: (
                    <span className="font-mono text-[13px] break-all">
                      {robinhoodMainnetChain.rpcUrls.default.http[0]}
                    </span>
                  ),
                  status: <StatusMark tone="ok">Active</StatusMark>,
                },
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
              Compiled with <code className="qp-code">solc 0.8.28</code> for the Cancun EVM. Bars
              show runtime size against the EIP-170 ceiling of{" "}
              {formatInt(EIP170_RUNTIME_LIMIT_BYTES)} bytes.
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
                <li
                  key={c.name}
                  className="grid grid-cols-12 gap-x-4 gap-y-3 px-5 md:px-7 py-5 items-center"
                >
                  <div className="col-span-12 md:col-span-4">
                    <div className="text-[15px] text-fg">
                      <code className="font-mono text-[14px]">{c.name}</code>
                      <span className="ml-2 text-[12.5px] text-fg-3">{c.detail}</span>
                    </div>
                    <p className="mt-1 text-[13px] leading-relaxed text-fg-3">{c.role}</p>
                  </div>
                  <div className="col-span-8 md:col-span-5 flex items-center gap-4">
                    <div
                      aria-hidden="true"
                      className="flex-1 h-1.5 rounded-full bg-sunken overflow-hidden"
                    >
                      <div
                        className="h-full rounded-full bg-accent"
                        style={{
                          width: `${(c.runtimeBytes / EIP170_RUNTIME_LIMIT_BYTES) * 100}%`,
                        }}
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
                All runtime artifacts fit within the 24,576-byte EIP-170 contract size limit on
                Cancun EVM.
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
            {
              href: "/security",
              eyebrow: "Security model",
              title: "Threat model and verifier controls",
            },
          ]}
        />
      </div>
    </>
  );
}
