"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownToLine, ExternalLink, RefreshCw, ShieldCheck } from "lucide-react";
import { QAPITUM_FEE_POLICY, ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppStrategiesPage() {
  const {
    mode,
    deploymentConfig,
    liveTelemetry,
    telemetryLoading,
    refreshTelemetry,
    onchainVault
  } = useQapitumApp();

  const isLocalOrTestnet = mode === "onchain" && (deploymentConfig.chainId === 31337 || deploymentConfig.chainId === 46630);
  const activeStrategyAddress = isLocalOrTestnet
    ? (onchainVault?.morphoVault ?? deploymentConfig.morphoVaultAddress)
    : ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address;

  const activeAssetAddress = isLocalOrTestnet
    ? (onchainVault?.asset ?? deploymentConfig.assetAddress)
    : ROBINHOOD_MAINNET_EXTERNAL.usdg.address;

  const currentFeeBps = onchainVault
    ? onchainVault.feeBps
    : QAPITUM_FEE_POLICY.defaultInitialVaultFeeBps;

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Supported Yield Strategies
          </h1>
          <p className="text-sm text-fg-2 mt-1 max-w-2xl">
            Qapitum integrates strictly with verified ERC-4626 lending vaults. Every personal vault
            binds its target strategy address directly inside the 320-byte ML-DSA-44 authorization
            payload.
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
              <GlassBadge tone={isLocalOrTestnet ? "testnet" : "mainnet"}>
                {isLocalOrTestnet
                  ? `${deploymentConfig.chainName} Simulation Pool`
                  : "Robinhood Chain (4663) · Verified External Vault"}
              </GlassBadge>
              <GlassBadge tone="verified">ERC-4626 VaultV2</GlassBadge>
            </div>
            <h2 className="text-xl sm:text-2xl font-medium text-fg pt-1">
              {isLocalOrTestnet
                ? "TestnetMorphoVaultV2 (USDG Lending Simulation)"
                : `${ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.name} (${ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.symbol})`}
            </h2>
            <p className="text-xs sm:text-sm text-fg-2">
              Underlying asset: Global Dollar (<code className="qp-code">USDG</code>, 6 decimals) ·
              Yield source: Overcollateralized Morpho lending market interest (not proof-of-stake staking)
            </p>
          </div>

          <div className="text-left sm:text-right">
            <div className="text-xs text-fg-3">Reference Net APY (Chain 4663)</div>
            <div className="text-2xl sm:text-3xl font-normal tabular-nums text-fg mt-0.5">
              {liveTelemetry && liveTelemetry.netApyPercent !== null
                ? `${liveTelemetry.netApyPercent.toFixed(2)}%`
                : "Unavailable"}
            </div>
            <div className="text-[11.5px] text-fg-3 mt-0.5">
              {liveTelemetry && liveTelemetry.netApyPercent !== null
                ? `Source: ${liveTelemetry.sourceAttribution}`
                : "Live RPC / indexer read unavailable"}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Mainnet Pool TVL</span>
            <div className="text-base font-medium font-mono text-fg">
              {liveTelemetry
                ? `$${(Number(liveTelemetry.totalAssetsRaw) / 1e6).toLocaleString(undefined, { maximumFractionDigits: 0 })} USDG`
                : "Unavailable"}
            </div>
            <span className="text-[11px] text-fg-3">Read directly via totalAssets()</span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Qapitum Protocol Fee</span>
            <div className="text-base font-medium font-mono text-fg">
              {(currentFeeBps / 100).toFixed(2)}% active (cap 10.00%)
            </div>
            <span className="text-[11px] text-fg-3">
              0% on principal; disabled (0 bps) by default pre-audit
            </span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Share Custody Model</span>
            <div className="text-base font-medium text-fg">Locked in Personal Vault</div>
            <span className="text-[11px] text-fg-3">
              Non-transferable without ML-DSA-44 exit signature
            </span>
          </div>

          <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-1">
            <span className="text-fg-3">Liquidity & Gates</span>
            <div className="text-base font-medium text-fg">Permissionless (0x0 Gates)</div>
            <span className="text-[11px] text-fg-3">
              Subject to available unborrowed Morpho pool liquidity
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-1.5">
            <div className="text-fg-3">Strategy Vault Contract</div>
            {activeStrategyAddress ? (
              <HexDataPill
                value={activeStrategyAddress}
                headChars={12}
                tailChars={10}
                href={
                  !isLocalOrTestnet
                    ? ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl
                    : undefined
                }
              />
            ) : (
              <span className="text-fg-3 font-mono">Not deployed on current endpoint</span>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="text-fg-3">Underlying USDG Asset Contract</div>
            {activeAssetAddress ? (
              <HexDataPill
                value={activeAssetAddress}
                headChars={12}
                tailChars={10}
                href={!isLocalOrTestnet ? ROBINHOOD_MAINNET_EXTERNAL.usdg.explorerUrl : undefined}
              />
            ) : (
              <span className="text-fg-3 font-mono">Not deployed on current endpoint</span>
            )}
          </div>
        </div>

        <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-2 text-xs text-fg-2 leading-relaxed">
          <div className="flex items-center gap-2 font-medium text-fg">
            <ShieldCheck className="w-4 h-4 text-accent" />
            Risk & Authorization Boundary
          </div>
          <p>
            Qapitum protects <strong>vault exit authorization</strong> using NIST FIPS 204 ML-DSA-44
            signatures. Qapitum does not insure or quantum-harden Morpho smart contracts, borrower
            collateral liquidations, USDG issuer reserves, or Robinhood Chain sequencer consensus.
            High market utilization can temporarily constrain instant withdrawal liquidity.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap gap-3">
            <Link href="/app/deposit">
              <GlassButton variant="primary" size="md">
                <ArrowDownToLine className="w-4 h-4" />
                Supply USDG to This Strategy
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
            1 verified strategy active · Additional vaults added only after onchain verification
          </span>
        </div>
      </GlassCard>
    </div>
  );
}
