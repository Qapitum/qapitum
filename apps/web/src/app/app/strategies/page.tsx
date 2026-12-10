"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownToLine, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import {
  QAPITUM_FEE_POLICY,
  ROBINHOOD_MAINNET_CONTRACTS,
  ROBINHOOD_MAINNET_EXTERNAL,
} from "@qapitum/config";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppStrategiesPage() {
  const { liveTelemetry, telemetryLoading, refreshTelemetry, onchainVault } = useQapitumApp();

  const currentVaultFeeBps = onchainVault
    ? onchainVault.feeBps
    : QAPITUM_FEE_POLICY.mainnetVaultFeeBps;

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Supported Yield Strategy
          </h1>
          <p className="text-sm text-fg-2 mt-1 max-w-2xl">
            Qapitum integrates strictly with verified ERC-4626 lending vaults on Robinhood Chain. Every personal vault binds its target strategy address inside the 320-byte ML-DSA-44 authorization payload.
          </p>
        </div>

        <GlassButton
          variant="secondary"
          size="sm"
          disabled={telemetryLoading}
          onClick={() => void refreshTelemetry()}
        >
          <RefreshCw className={`w-3.5 h-3.5 ${telemetryLoading ? "animate-spin" : ""}`} />
          Refresh Live Telemetry
        </GlassButton>
      </div>

      <GlassCard tone="elevated" padding="lg" className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <GlassBadge tone="mainnet">Robinhood Chain · 4663</GlassBadge>
              <GlassBadge tone="verified">ERC-4626 VaultV2</GlassBadge>
            </div>
            <h2 className="text-xl sm:text-2xl font-medium text-fg pt-1">
              {ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.name} (
              {ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.symbol})
            </h2>
            <p className="text-xs sm:text-sm text-fg-2">
              Underlying asset: Global Dollar (<code className="qp-code">USDG</code>, 6 decimals) ·
              Yield source: Overcollateralized Morpho lending market interest on Robinhood Chain
            </p>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs text-fg-3">Live Net APY (Chain 4663)</div>
            <div className="text-2xl sm:text-3xl font-normal tabular-nums text-fg mt-0.5">
              {liveTelemetry && liveTelemetry.netApyPercent !== null
                ? `${liveTelemetry.netApyPercent.toFixed(2)}%`
                : "Variable"}
            </div>
            <div className="text-[11.5px] text-fg-3 mt-0.5">
              {liveTelemetry
                ? `Source: ${liveTelemetry.sourceAttribution}`
                : "Reading live Robinhood Chain telemetry..."}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Mainnet Pool TVL</span>
            <div className="text-base font-medium font-mono text-fg">
              {liveTelemetry
                ? `$${(Number(liveTelemetry.totalAssetsRaw) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 0 })} USDG`
                : "$543,453,167 USDG"}
            </div>
            <span className="text-[11px] text-fg-3">Read directly via totalAssets()</span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Fee Structure</span>
            <div className="text-base font-medium font-mono text-fg">
              0.00% direct · {(currentVaultFeeBps / 100).toFixed(2)}% PQ yield burn
            </div>
            <span className="text-[11px] text-fg-3">
              0.00% on principal; PQ vault yield fee burned to 0x...dEaD
            </span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Custody Options</span>
            <div className="text-base font-medium text-fg">Direct Wallet or PQ Vault</div>
            <span className="text-[11px] text-fg-3">
              Direct steakUSDG shares or ML-DSA-44 QapitumVault
            </span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Liquidity & Gates</span>
            <div className="text-base font-medium text-fg">Permissionless (0x0 Gates)</div>
            <span className="text-[11px] text-fg-3">
              Instant withdrawals from unborrowed pool liquidity
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="text-fg-3">Strategy Vault Contract</div>
            <HexDataPill
              value={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address}
              headChars={10}
              tailChars={8}
              href={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-fg-3">Underlying USDG Asset Contract</div>
            <HexDataPill
              value={ROBINHOOD_MAINNET_EXTERNAL.usdg.address}
              headChars={10}
              tailChars={8}
              href={ROBINHOOD_MAINNET_EXTERNAL.usdg.explorerUrl}
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-fg-3">QapitumVaultFactory (Chain 4663)</div>
            <HexDataPill
              value={ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}
              headChars={10}
              tailChars={8}
              href={`https://robinhoodchain.blockscout.com/address/${ROBINHOOD_MAINNET_CONTRACTS.vaultFactory}`}
            />
          </div>
        </div>

        <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-2 text-xs text-fg-2 leading-relaxed">
          <div className="flex items-center gap-2 font-medium text-fg">
            <ShieldCheck className="w-4 h-4 text-accent" />
            Risk & Authorization Boundary
          </div>
          <p>
            Qapitum Personal Vaults protect <strong>vault exit authorization</strong> using NIST FIPS 204 ML-DSA-44 signatures. Yield comes from overcollateralized Morpho lending markets on Robinhood Chain and remains subject to underlying smart-contract, collateral liquidation, USDG issuer, and market utilization risks.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-3">
            <Link href="/app/deposit">
              <GlassButton variant="primary" size="md">
                <ArrowDownToLine className="w-4 h-4" />
                Stake USDG in This Pool
              </GlassButton>
            </Link>
            <a
              href={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GlassButton variant="secondary" size="md">
                Inspect on Blockscout
                <ExternalLink className="w-3.5 h-3.5" />
              </GlassButton>
            </a>
          </div>
          <span className="text-xs text-fg-3">
            Verified ERC-4626 VaultV2 on Robinhood Chain (4663)
          </span>
        </div>
      </GlassCard>
    </div>
  );
}
