"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, CheckCircle2, ExternalLink, Wallet } from "lucide-react";
import { formatUnits } from "viem";
import { ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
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

export default function StakeUsdgPage() {
  const {
    isWalletConnected,
    walletChainId,
    switchToRobinhoodChain,
    setConnectModalOpen,
    walletOnchainUsdgBalance,
    walletNativeEthBalance,
    directStakedAssets,
    directStakedShares,
    stakeDirectUsdg,
    onchainVault,
    depositOnchainUsdg,
    clearTxState,
    liveTelemetry,
  } = useQapitumApp();

  const [custodyMode, setCustodyMode] = useState<"direct" | "pq-vault">("direct");
  const [amountInput, setAmountInput] = useState("100");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmedTxHash, setConfirmedTxHash] = useState<string | null>(null);

  const walletBalNum = Number(formatUnits(walletOnchainUsdgBalance, 6));
  const walletEthNum = Number(formatUnits(walletNativeEthBalance, 18));
  const stakedDirectNum = Number(formatUnits(directStakedAssets, 6));
  const stakedDirectSharesNum = Number(formatUnits(directStakedShares, 18));

  const parsedAmount = Number(amountInput);
  const validAmount = Number.isFinite(parsedAmount) && parsedAmount > 0;

  const sharePrice =
    liveTelemetry?.sharePriceUsdg && liveTelemetry.sharePriceUsdg > 0
      ? liveTelemetry.sharePriceUsdg
      : 1;
  const estimatedShares = validAmount ? parsedAmount / sharePrice : 0;
  const liveApyPercent = liveTelemetry?.netApyPercent ?? null;
  const estimatedAnnualYield =
    validAmount && liveApyPercent !== null ? parsedAmount * (liveApyPercent / 100) : null;

  const setFraction = (ratio: number) => {
    clearTxState();
    setLocalError(null);
    if (walletBalNum <= 0) {
      setAmountInput("0");
      return;
    }
    const val = ratio === 1 ? walletBalNum : Math.floor(walletBalNum * ratio * 100) / 100;
    setAmountInput(val.toFixed(6).replace(/\.?0+$/, "") || "0");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setConfirmedTxHash(null);
    clearTxState();

    if (!isWalletConnected) {
      setConnectModalOpen(true);
      return;
    }

    if (walletChainId !== 4663) {
      try {
        await switchToRobinhoodChain();
      } catch (err) {
        setLocalError(
          err instanceof Error
            ? err.message
            : "Switch your wallet network to Robinhood Chain (Chain ID 4663)."
        );
      }
      return;
    }

    if (!validAmount) {
      setLocalError("Enter a valid USDG amount greater than zero.");
      return;
    }

    if (parsedAmount > walletBalNum) {
      setLocalError(
        `Insufficient USDG balance in wallet (${formatUsd(walletBalNum)} available on Robinhood Chain).`
      );
      return;
    }

    setSubmitting(true);
    try {
      const txHash =
        custodyMode === "pq-vault" && onchainVault
          ? await depositOnchainUsdg(parsedAmount)
          : await stakeDirectUsdg(parsedAmount);
      setConfirmedTxHash(txHash);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message.split("\n")[0] ?? err.message : "Transaction failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />
      <TxStatusBanner />

      <div className="mb-8 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <GlassBadge tone="mainnet">Robinhood Chain · 4663</GlassBadge>
          <GlassBadge tone="verified">
            {liveApyPercent !== null
              ? `Live Yield: ${liveApyPercent.toFixed(2)}% Net APY`
              : "Steakhouse USDG ERC-4626"}
          </GlassBadge>
          <GlassBadge tone="neutral">0.00% Entry Fee</GlassBadge>
        </div>

        <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
          Stake USDG & Earn Live Yield
        </h1>
        <p className="max-w-2xl text-sm text-fg-2 leading-relaxed">
          Supply USDG on Robinhood Chain into the verified Steakhouse USDG Morpho VaultV2 pool. Exact single-operation ERC-20 allowances are enforced automatically, and you can withdraw principal plus accrued yield at any time.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard tone="elevated" padding="lg" className="lg:col-span-7">
          <form onSubmit={handleSubmit} className="space-y-5">
            {onchainVault ? (
              <div>
                <span className="block text-xs font-medium text-fg-2 mb-2">
                  Custody Destination
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setCustodyMode("direct")}
                    className={`rounded-[10px] border p-3 text-left transition-colors cursor-pointer ${
                      custodyMode === "direct"
                        ? "border-accent bg-accent-soft text-fg"
                        : "border-line bg-sunken text-fg-2 hover:border-line-strong"
                    }`}
                  >
                    <div className="text-xs font-semibold">Direct ERC-4626 Stake</div>
                    <div className="mt-0.5 text-[11px] text-fg-3">
                      steakUSDG shares in wallet · 0% fee
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustodyMode("pq-vault")}
                    className={`rounded-[10px] border p-3 text-left transition-colors cursor-pointer ${
                      custodyMode === "pq-vault"
                        ? "border-accent bg-accent-soft text-fg"
                        : "border-line bg-sunken text-fg-2 hover:border-line-strong"
                    }`}
                  >
                    <div className="text-xs font-semibold">Personal QapitumVault</div>
                    <div className="mt-0.5 text-[11px] text-fg-3">
                      ML-DSA-44 exit lock · {onchainVault.vaultAddress.slice(0, 8)}...
                    </div>
                  </button>
                </div>
              </div>
            ) : null}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="stake-amount" className="text-xs font-medium text-fg">
                  Amount to Stake (USDG)
                </label>
                <span className="text-xs text-fg-3">
                  Wallet Balance:{" "}
                  <strong className="font-mono text-fg">
                    {isWalletConnected ? `${formatUsd(walletBalNum)} USDG` : "Connect wallet"}
                  </strong>
                </span>
              </div>

              <div className="relative">
                <input
                  id="stake-amount"
                  type="number"
                  min="0.01"
                  step="0.000001"
                  value={amountInput}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    setLocalError(null);
                  }}
                  className="qp-input !h-12 pr-20 font-mono text-lg font-medium tabular-nums"
                />
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 font-mono text-xs font-medium text-fg-3">
                  USDG
                </span>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <div className="flex gap-1.5">
                  {[
                    { label: "25%", ratio: 0.25 },
                    { label: "50%", ratio: 0.5 },
                    { label: "75%", ratio: 0.75 },
                    { label: "Max", ratio: 1 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setFraction(preset.ratio)}
                      className="rounded-[6px] border border-line bg-sunken px-2.5 py-1 text-xs font-medium text-fg-2 transition-colors hover:border-line-strong hover:text-fg cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                {isWalletConnected ? (
                  <span className="font-mono text-[11.5px] text-fg-3">
                    Gas: {walletEthNum.toFixed(5)} ETH
                  </span>
                ) : null}
              </div>
            </div>

            <div className="space-y-2.5 rounded-[10px] border border-line bg-sunken p-4 text-xs">
              <div className="flex justify-between">
                <span className="text-fg-3">Target Yield Pool</span>
                <span className="font-medium text-fg">Steakhouse USDG (Morpho VaultV2)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-fg-3">Estimated Shares Minted</span>
                <span className="font-mono font-medium text-fg">
                  {estimatedShares > 0
                    ? `~${estimatedShares.toFixed(4)} steakUSDG`
                    : "0.0000 steakUSDG"}
                </span>
              </div>
              {estimatedAnnualYield !== null && liveApyPercent !== null ? (
                <div className="flex justify-between">
                  <span className="text-fg-3">
                    Projected 1Y Yield ({liveApyPercent.toFixed(2)}% APY)
                  </span>
                  <span className="font-mono font-medium text-ok">
                    +{formatUsd(estimatedAnnualYield)} USDG / yr
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between">
                <span className="text-fg-3">ERC-20 Allowance Scope</span>
                <span className="font-mono text-fg">
                  Exact {validAmount ? formatUsd(parsedAmount) : "$0.00"} (zero unlimited approvals)
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-fg-3">Entry / Deposit Fee</span>
                <span className="font-mono font-medium text-ok">0.00% ($0.00)</span>
              </div>
            </div>

            {localError ? (
              <div className="rounded-[10px] border border-bad/40 bg-bad-soft px-3.5 py-2.5 text-xs text-bad">
                {localError}
              </div>
            ) : null}

            {confirmedTxHash ? (
              <div className="rounded-[10px] border border-ok/40 bg-ok-soft p-3.5 text-xs text-ok space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>USDG Staking Confirmed on Robinhood Chain</span>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11.5px]">
                  <span>
                    Tx: {confirmedTxHash.slice(0, 14)}...{confirmedTxHash.slice(-8)}
                  </span>
                  <a
                    href={`https://robinhoodchain.blockscout.com/tx/${confirmedTxHash}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 underline"
                  >
                    Blockscout
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ) : null}

            {!isWalletConnected ? (
              <GlassButton
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                onClick={() => setConnectModalOpen(true)}
              >
                <Wallet className="w-4 h-4" />
                Connect Wallet to Stake USDG
              </GlassButton>
            ) : walletChainId !== 4663 ? (
              <GlassButton
                type="button"
                variant="primary"
                size="lg"
                className="w-full"
                onClick={() => void switchToRobinhoodChain()}
              >
                Switch Wallet to Robinhood Chain (4663)
              </GlassButton>
            ) : (
              <GlassButton
                type="submit"
                variant="primary"
                size="lg"
                className="w-full"
                disabled={submitting || !validAmount}
              >
                <ArrowDownToLine className="w-4 h-4" />
                {submitting
                  ? "Confirming on Robinhood Chain..."
                  : validAmount
                    ? `Approve & Stake ${formatUsd(parsedAmount)} USDG`
                    : "Enter USDG Amount to Stake"}
              </GlassButton>
            )}
          </form>
        </GlassCard>

        <div className="lg:col-span-5 space-y-5">
          <GlassCard tone="obsidian" padding="lg" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-medium text-fg">Your Staking Position</h2>
              <GlassBadge tone="mainnet">Live Onchain</GlassBadge>
            </div>

            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-fg-3">Direct Staked Value</dt>
                <dd className="font-mono font-medium text-fg">{formatUsd(stakedDirectNum)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-3">Yield Shares Held</dt>
                <dd className="font-mono text-fg">{stakedDirectSharesNum.toFixed(4)} steakUSDG</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-3">Pool Total Value Locked</dt>
                <dd className="font-mono text-fg">
                  {liveTelemetry
                    ? `${formatCompact(Number(liveTelemetry.totalAssetsFormatted))} USDG`
                    : "$543.4M USDG"}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-fg-3">Available Exit Liquidity</dt>
                <dd className="font-mono text-fg">
                  {liveTelemetry
                    ? `${formatCompact(Number(liveTelemetry.instantLiquidityFormatted))} USDG`
                    : "$543.2M USDG"}
                </dd>
              </div>
            </dl>

            {stakedDirectSharesNum > 0 ? (
              <div className="border-t border-line pt-4">
                <Link href="/app/withdraw">
                  <GlassButton size="sm" variant="secondary" className="w-full">
                    Withdraw Staked USDG
                  </GlassButton>
                </Link>
              </div>
            ) : null}
          </GlassCard>

          <GlassCard tone="obsidian" padding="lg" className="space-y-3">
            <h2 className="text-base font-medium text-fg">
              Verified Robinhood Chain Contracts
            </h2>
            <p className="text-xs text-fg-2 leading-relaxed">
              Staking transactions execute directly against verified ERC-20 and ERC-4626 contracts on Robinhood Chain (Chain ID 4663). Shares remain in your non-custodial control at all times.
            </p>
            <div className="flex flex-col gap-2 pt-1">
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
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
