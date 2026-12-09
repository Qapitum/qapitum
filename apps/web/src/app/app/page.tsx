"use client";

import React from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowUpFromLine, ShieldCheck, Wallet } from "lucide-react";
import { formatUnits } from "viem";
import { ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import {
  GlassBadge,
  GlassButton,
  GlassCard,
  GlassStatTile,
  HexDataPill,
} from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { TxStatusBanner } from "@/components/wallet/TxStatusBanner";
import { useQapitumApp } from "@/context/QapitumAppContext";

function formatUsd(n: number): string {
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  return formatUsd(n);
}

export default function VaultOverviewPage() {
  const {
    deploymentConfig,
    isWalletConnected,
    walletAddress,
    walletChainId,
    switchToRobinhoodChain,
    setConnectModalOpen,
    walletOnchainUsdgBalance,
    walletNativeEthBalance,
    directStakedShares,
    directStakedAssets,
    pqKeyPair,
    backupConfirmed,
    onchainVault,
    clearTxState,
    deployOnchainVault,
    liveTelemetry,
  } = useQapitumApp();

  const walletUsdgNum = Number(formatUnits(walletOnchainUsdgBalance, 6));
  const walletEthNum = Number(formatUnits(walletNativeEthBalance, 18));
  const directStakedNum = Number(formatUnits(directStakedAssets, 6));
  const directSharesNum = Number(formatUnits(directStakedShares, 18));
  const vaultGrossNum = onchainVault
    ? Number(formatUnits(onchainVault.grossPositionAssets, 6))
    : 0;
  const totalStakedUsdg = directStakedNum + vaultGrossNum;

  const liveApyDisplay =
    liveTelemetry?.netApyPercent !== null && liveTelemetry?.netApyPercent !== undefined
      ? `${liveTelemetry.netApyPercent.toFixed(2)}%`
      : "Live";

  const liveTvlDisplay = liveTelemetry
    ? formatCompact(Number(liveTelemetry.totalAssetsFormatted))
    : "$543.4M";

  const handleDeployVault = async () => {
    clearTxState();
    try {
      await deployOnchainVault();
    } catch {
      // surfaced via TxStatusBanner
    }
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />
      <TxStatusBanner />

      <div className="flex flex-wrap items-start justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            USDG Staking & Vault Portfolio
          </h1>
          <p className="text-sm text-fg-2 mt-1 max-w-2xl">
            Stake USDG directly into the verified Steakhouse USDG ERC-4626 liquidity pool on Robinhood Chain (Chain ID 4663) or manage isolated ML-DSA-44 post-quantum vaults.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!isWalletConnected ? (
            <GlassButton variant="primary" onClick={() => setConnectModalOpen(true)}>
              <Wallet className="w-4 h-4" />
              Connect Wallet
            </GlassButton>
          ) : walletChainId !== 4663 ? (
            <GlassButton variant="primary" onClick={() => void switchToRobinhoodChain()}>
              Switch to Robinhood Chain
            </GlassButton>
          ) : null}
          <Link href="/app/deposit">
            <GlassButton
              variant={isWalletConnected && walletChainId === 4663 ? "primary" : "secondary"}
            >
              <ArrowDownToLine className="w-4 h-4" />
              Stake USDG
            </GlassButton>
          </Link>
          <Link href="/app/withdraw">
            <GlassButton variant="secondary">
              <ArrowUpFromLine className="w-4 h-4" />
              Withdraw
            </GlassButton>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <GlassStatTile
          label="Your Staked USDG"
          value={formatUsd(totalStakedUsdg)}
          unit="USDG"
          accent="emerald"
          caption={
            directSharesNum > 0
              ? `${directSharesNum.toFixed(4)} steakUSDG yield shares`
              : isWalletConnected
                ? "Ready to stake on Robinhood Chain"
                : "Connect wallet to inspect staked balance"
          }
        />
        <GlassStatTile
          label="Available Wallet Balance"
          value={isWalletConnected ? formatUsd(walletUsdgNum) : "$0.00"}
          unit="USDG"
          caption={
            isWalletConnected
              ? `Gas balance: ${walletEthNum.toFixed(5)} ETH on Chain 4663`
              : "USDG (0x5fc5...d168) on Robinhood Chain"
          }
        />
        <GlassStatTile
          label="Live Net APY"
          value={liveApyDisplay}
          caption="Steakhouse USDG ERC-4626 variable yield"
        />
        <GlassStatTile
          label="Strategy Pool TVL"
          value={liveTvlDisplay}
          unit="USDG"
          caption={
            liveTelemetry
              ? `${formatCompact(Number(liveTelemetry.instantLiquidityFormatted))} instant exit liquidity`
              : "Verified Morpho VaultV2 on Robinhood Chain"
          }
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard tone="elevated" padding="lg" className="lg:col-span-7 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <GlassBadge tone="mainnet">Live on Robinhood Chain</GlassBadge>
            <GlassBadge tone="verified">0.00% Entry & Exit Fee</GlassBadge>
          </div>

          <div className="space-y-1.5">
            <h2 className="text-xl font-medium text-fg">
              Direct Steakhouse USDG Staking (ERC-4626)
            </h2>
            <p className="text-xs sm:text-sm text-fg-2 leading-relaxed">
              Supply USDG directly into the institutional Steakhouse USDG Morpho VaultV2 pool on Robinhood Chain. Yield accrues continuously inside appreciating{" "}
              <code className="qp-code">steakUSDG</code> shares held directly in your wallet, with instant non-custodial withdrawals at any time.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-[10px] border border-line bg-sunken p-4 text-xs">
            <div>
              <div className="text-fg-3">Staked Value</div>
              <div className="mt-1 text-base font-medium font-mono text-fg">
                {formatUsd(directStakedNum)}
              </div>
            </div>
            <div>
              <div className="text-fg-3">Share Balance</div>
              <div className="mt-1 text-base font-medium font-mono text-fg">
                {directSharesNum.toFixed(4)} steakUSDG
              </div>
            </div>
            <div>
              <div className="text-fg-3">Share Price</div>
              <div className="mt-1 text-base font-medium font-mono text-fg">
                {liveTelemetry
                  ? `${liveTelemetry.sharePriceUsdg.toFixed(6)} USDG`
                  : "1.000000 USDG"}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <HexDataPill
              label="USDG"
              value={ROBINHOOD_MAINNET_EXTERNAL.usdg.address}
              href={ROBINHOOD_MAINNET_EXTERNAL.usdg.explorerUrl}
            />
            <HexDataPill
              label="Steakhouse USDG"
              value={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address}
              href={ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.explorerUrl}
            />
          </div>

          <div className="flex flex-wrap gap-3 border-t border-line pt-4">
            <Link href="/app/deposit">
              <GlassButton variant="primary">
                <ArrowDownToLine className="w-4 h-4" />
                Stake USDG Now
              </GlassButton>
            </Link>
            {directSharesNum > 0 ? (
              <Link href="/app/withdraw">
                <GlassButton variant="secondary">Withdraw USDG</GlassButton>
              </Link>
            ) : null}
            <Link href="/app/strategies">
              <GlassButton variant="ghost">Inspect Pool Telemetry</GlassButton>
            </Link>
          </div>
        </GlassCard>

        <GlassCard tone="obsidian" padding="lg" className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-accent" />
              <h2 className="text-lg font-medium text-fg">Post-Quantum Personal Vault</h2>
            </div>
            <GlassBadge tone={onchainVault ? "mainnet" : "verified"}>ML-DSA-44</GlassBadge>
          </div>

          <p className="text-xs text-fg-2 leading-relaxed">
            Isolate USDG yield inside a dedicated <code className="qp-code">QapitumVault</code> contract where every withdrawal requires an onchain 2,420-byte NIST FIPS 204 ML-DSA-44 lattice signature.
          </p>

          <dl className="space-y-2.5 border-t border-line pt-4 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-fg-3">Connected Wallet</dt>
              <dd className="font-mono text-fg">
                {walletAddress
                  ? `${walletAddress.slice(0, 8)}...${walletAddress.slice(-6)}`
                  : "Not connected"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fg-3">ML-DSA-44 Key Fingerprint</dt>
              <dd className="font-mono text-fg">
                {onchainVault
                  ? `${onchainVault.pkBlobCodehash.slice(0, 12)}...`
                  : pqKeyPair
                    ? `${pqKeyPair.fingerprint.slice(0, 12)}...`
                    : "Configure in PQ Keys"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fg-3">Encrypted Recovery Backup</dt>
              <dd className="font-medium text-fg">
                {backupConfirmed ? "Restored & Verified" : "Argon2id + AES-256-GCM"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-fg-3">Personal Vault Contract</dt>
              <dd className="font-mono text-fg">
                {onchainVault
                  ? `${onchainVault.vaultAddress.slice(0, 10)}...${onchainVault.vaultAddress.slice(-6)}`
                  : deploymentConfig.factoryAddress
                    ? "Ready to deploy"
                    : "Configurable in Wallet Settings"}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap gap-2.5 border-t border-line pt-4">
            {!pqKeyPair || !backupConfirmed ? (
              <Link href="/app/security">
                <GlassButton size="sm" variant="secondary">
                  {!pqKeyPair ? "Generate ML-DSA-44 Keypair" : "Seal & Verify Key Backup"}
                </GlassButton>
              </Link>
            ) : !onchainVault && deploymentConfig.factoryAddress ? (
              <GlassButton size="sm" variant="primary" onClick={() => void handleDeployVault()}>
                Deploy Personal QapitumVault
              </GlassButton>
            ) : (
              <Link href="/app/security">
                <GlassButton size="sm" variant="secondary">
                  Manage PQ Keys & Backup
                </GlassButton>
              </Link>
            )}
          </div>
        </GlassCard>
      </div>
    </div>
  );
}
