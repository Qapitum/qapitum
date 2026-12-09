"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowUpFromLine, CheckCircle2, ExternalLink, Wallet } from "lucide-react";
import { formatUnits, parseUnits, type Address } from "viem";
import { calculateYieldFeeBreakdown } from "@qapitum/sdk";
import { GlassBadge, GlassButton, GlassCard } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { TxStatusBanner } from "@/components/wallet/TxStatusBanner";
import { useQapitumApp } from "@/context/QapitumAppContext";

function formatUsd(n: number): string {
  return `$${n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export default function WithdrawPage() {
  const {
    isWalletConnected,
    walletAddress,
    walletChainId,
    switchToRobinhoodChain,
    setConnectModalOpen,
    directStakedShares,
    directStakedAssets,
    unstakeDirectUsdg,
    pqKeyPair,
    onchainVault,
    clearTxState,
    signAndWithdrawOnchainUsdg,
  } = useQapitumApp();

  const hasDirectPosition = directStakedShares > 0n;
  const hasVaultPosition = Boolean(onchainVault && onchainVault.currentShares > 0n);

  const [sourceMode, setSourceMode] = useState<"direct" | "pq-vault">("direct");
  const [amountInput, setAmountInput] = useState("100");
  const [redeemAll, setRedeemAll] = useState(false);
  const [recipient, setRecipient] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmedTxHash, setConfirmedTxHash] = useState<string | null>(null);
  const [signatureBytes, setSignatureBytes] = useState<number | null>(null);

  useEffect(() => {
    if (!hasDirectPosition && hasVaultPosition) {
      setSourceMode("pq-vault");
    }
  }, [hasDirectPosition, hasVaultPosition]);

  useEffect(() => {
    if (walletAddress && !recipient) {
      setRecipient(walletAddress);
    }
  }, [recipient, walletAddress]);

  const directMaxUsdg = Number(formatUnits(directStakedAssets, 6));
  const vaultMaxUsdg = onchainVault
    ? Number(formatUnits(onchainVault.grossPositionAssets, 6))
    : 0;
  const activeMaxUsdg = sourceMode === "pq-vault" ? vaultMaxUsdg : directMaxUsdg;

  const requestedUsdg = redeemAll ? activeMaxUsdg : Number(amountInput);
  const validAmount = Number.isFinite(requestedUsdg) && requestedUsdg > 0;

  const vaultFeeBreakdown = useMemo(() => {
    if (sourceMode !== "pq-vault" || !onchainVault || onchainVault.currentShares === 0n) {
      return null;
    }
    if (!validAmount) return null;

    const grossReq = redeemAll
      ? onchainVault.grossPositionAssets
      : parseUnits(Math.min(requestedUsdg, vaultMaxUsdg).toFixed(6), 6);
    if (grossReq <= 0n || onchainVault.grossPositionAssets === 0n) return null;

    const sharesToBurn = redeemAll
      ? onchainVault.currentShares
      : (onchainVault.currentShares * grossReq) / onchainVault.grossPositionAssets;
    if (sharesToBurn <= 0n) return null;

    return calculateYieldFeeBreakdown({
      totalVaultShares: onchainVault.currentShares,
      sharesToBurn:
        sharesToBurn > onchainVault.currentShares ? onchainVault.currentShares : sharesToBurn,
      grossAssetsOut:
        grossReq > onchainVault.grossPositionAssets ? onchainVault.grossPositionAssets : grossReq,
      costBasisAssets: onchainVault.costBasisAssets,
      lossCarryforwardAssets: onchainVault.lossCarryforwardAssets,
      feeBps: onchainVault.feeBps,
      feeRecipientConfigured:
        onchainVault.feeRecipient !== "0x0000000000000000000000000000000000000000",
    });
  }, [onchainVault, redeemAll, requestedUsdg, sourceMode, validAmount, vaultMaxUsdg]);

  const handleSetMax = () => {
    setRedeemAll(true);
    setAmountInput(activeMaxUsdg.toFixed(6).replace(/\.?0+$/, "") || "0");
    setLocalError(null);
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setConfirmedTxHash(null);
    setSignatureBytes(null);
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
    if (!/^0x[0-9a-fA-F]{40}$/.test(recipient.trim())) {
      setLocalError("Enter a valid 20-byte EVM recipient address (0x...).");
      return;
    }
    if (!validAmount || requestedUsdg > activeMaxUsdg + 0.000001) {
      setLocalError(`Enter a valid withdrawal amount up to ${formatUsd(activeMaxUsdg)} USDG.`);
      return;
    }

    setSubmitting(true);
    try {
      if (sourceMode === "pq-vault") {
        const res = await signAndWithdrawOnchainUsdg({
          amountUsdg: requestedUsdg,
          recipient: recipient.trim() as Address,
          redeemAll,
        });
        setConfirmedTxHash(res.txHash);
        setSignatureBytes(res.signatureBytes);
      } else {
        const txHash = await unstakeDirectUsdg({
          amountUsdg: requestedUsdg,
          recipient: recipient.trim() as Address,
          redeemAll,
        });
        setConfirmedTxHash(txHash);
      }
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message.split("\n")[0] ?? err.message : "Withdrawal failed."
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
          <GlassBadge tone="verified">Instant Non-Custodial Liquidity</GlassBadge>
          {sourceMode === "pq-vault" ? (
            <GlassBadge tone="verified">ML-DSA-44 Verified Exit</GlassBadge>
          ) : null}
        </div>

        <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
          Withdraw Staked USDG
        </h1>
        <p className="max-w-2xl text-sm text-fg-2 leading-relaxed">
          Redeem yield-bearing <code className="qp-code">steakUSDG</code> shares back into USDG directly to your recipient address on Robinhood Chain.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <GlassCard tone="elevated" padding="lg" className="lg:col-span-7">
          <form onSubmit={handleWithdraw} className="space-y-5">
            {onchainVault ? (
              <div>
                <span className="block text-xs font-medium text-fg-2 mb-2">
                  Position Source
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode("direct");
                      setRedeemAll(false);
                    }}
                    className={`rounded-[10px] border p-3 text-left transition-colors cursor-pointer ${
                      sourceMode === "direct"
                        ? "border-accent bg-accent-soft text-fg"
                        : "border-line bg-sunken text-fg-2"
                    }`}
                  >
                    <div className="text-xs font-semibold">Direct Steakhouse USDG</div>
                    <div className="mt-0.5 font-mono text-[11px] text-fg-3">
                      {formatUsd(directMaxUsdg)} staked
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSourceMode("pq-vault");
                      setRedeemAll(false);
                    }}
                    className={`rounded-[10px] border p-3 text-left transition-colors cursor-pointer ${
                      sourceMode === "pq-vault"
                        ? "border-accent bg-accent-soft text-fg"
                        : "border-line bg-sunken text-fg-2"
                    }`}
                  >
                    <div className="text-xs font-semibold">Personal QapitumVault</div>
                    <div className="mt-0.5 font-mono text-[11px] text-fg-3">
                      {formatUsd(vaultMaxUsdg)} staked · ML-DSA-44
                    </div>
                  </button>
                </div>
              </div>
            ) : null}

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="withdraw-amount" className="text-xs font-medium text-fg">
                  Withdrawal Amount (USDG)
                </label>
                <button
                  type="button"
                  onClick={handleSetMax}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  Withdraw Max ({formatUsd(activeMaxUsdg)})
                </button>
              </div>
              <input
                id="withdraw-amount"
                type="number"
                min="0.000001"
                step="0.000001"
                value={redeemAll ? activeMaxUsdg.toFixed(6) : amountInput}
                onChange={(e) => {
                  setRedeemAll(false);
                  setAmountInput(e.target.value);
                  setLocalError(null);
                }}
                className="qp-input !h-12 font-mono text-lg font-medium tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="withdraw-recipient" className="block text-xs font-medium text-fg mb-1.5">
                Recipient EVM Address
              </label>
              <input
                id="withdraw-recipient"
                type="text"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
                placeholder="0x..."
                className="qp-input font-mono text-xs"
              />
            </div>

            {sourceMode === "direct" ? (
              <div className="space-y-2 rounded-[10px] border border-line bg-sunken p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-fg-3">Staked Balance</span>
                  <span className="font-mono text-fg">{formatUsd(directMaxUsdg)} USDG</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">Withdrawal Fee</span>
                  <span className="font-mono font-medium text-ok">0.00% ($0.00)</span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-medium text-fg">
                  <span>Net USDG to Recipient</span>
                  <span className="font-mono">
                    {validAmount ? formatUsd(Math.min(requestedUsdg, directMaxUsdg)) : "$0.00"}
                  </span>
                </div>
              </div>
            ) : vaultFeeBreakdown ? (
              <div className="space-y-2 rounded-[10px] border border-line bg-sunken p-4 text-xs">
                <div className="flex justify-between">
                  <span className="text-fg-3">Principal Portion (0% fee)</span>
                  <span className="font-mono text-fg">
                    {formatUsd(Number(formatUnits(vaultFeeBreakdown.principalPortion, 6)))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">Realized Net Yield</span>
                  <span className="font-mono text-ok">
                    +{formatUsd(Number(formatUnits(vaultFeeBreakdown.realizedGain, 6)))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">
                    Vault Performance Fee ({((onchainVault?.feeBps ?? 0) / 100).toFixed(2)}%)
                  </span>
                  <span className="font-mono text-fg">
                    -{formatUsd(Number(formatUnits(vaultFeeBreakdown.protocolFeeAssets, 6)))}
                  </span>
                </div>
                <div className="flex justify-between border-t border-line pt-2 font-medium text-fg">
                  <span>Net USDG to Recipient</span>
                  <span className="font-mono">
                    {formatUsd(Number(formatUnits(vaultFeeBreakdown.netAssetsToRecipient, 6)))}
                  </span>
                </div>
              </div>
            ) : null}

            {sourceMode === "pq-vault" && !pqKeyPair ? (
              <div className="rounded-[10px] border border-gold/40 bg-gold-soft p-3 text-xs text-gold">
                Your ML-DSA-44 secret key is currently locked.{" "}
                <Link href="/app/security" className="font-medium underline">
                  Unlock your encrypted backup
                </Link>{" "}
                to sign a Personal Vault withdrawal.
              </div>
            ) : null}

            {localError ? (
              <div className="rounded-[10px] border border-bad/40 bg-bad-soft p-3 text-xs text-bad">
                {localError}
              </div>
            ) : null}

            {confirmedTxHash ? (
              <div className="rounded-[10px] border border-ok/40 bg-ok-soft p-3.5 text-xs text-ok space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Withdrawal Settled on Robinhood Chain
                    {signatureBytes
                      ? ` (${signatureBytes.toLocaleString()}-byte ML-DSA-44 signature)`
                      : ""}
                  </span>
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
                Connect Wallet to Withdraw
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
                disabled={
                  submitting || activeMaxUsdg <= 0 || (sourceMode === "pq-vault" && !pqKeyPair)
                }
              >
                <ArrowUpFromLine className="w-4 h-4" />
                {submitting
                  ? "Settling Withdrawal on Robinhood Chain..."
                  : activeMaxUsdg <= 0
                    ? "No Staked USDG Balance to Withdraw"
                    : sourceMode === "pq-vault"
                      ? "Sign ML-DSA-44 & Withdraw USDG"
                      : `Withdraw ${validAmount ? formatUsd(Math.min(requestedUsdg, directMaxUsdg)) : ""} USDG`}
              </GlassButton>
            )}
          </form>
        </GlassCard>

        <GlassCard tone="obsidian" padding="lg" className="lg:col-span-5 space-y-4">
          <h2 className="text-base font-medium text-fg">Non-Custodial Exit Guarantees</h2>
          <p className="text-xs text-fg-2 leading-relaxed">
            Staked USDG liquidity lives directly on Robinhood Chain (Chain ID 4663) with zero lockup periods, zero withdrawal queues, and zero administrative pause keys over user redemptions.
          </p>
          <ul className="space-y-2.5 text-xs text-fg-2 leading-relaxed">
            <li>
              <strong className="text-fg">Direct ERC-4626 Staking:</strong> Calls{" "}
              <code className="qp-code">redeem</code> or <code className="qp-code">withdraw</code>{" "}
              directly on <code className="qp-code">0xBeEf...09dd</code> with 0% fee.
            </li>
            <li>
              <strong className="text-fg">Personal QapitumVault:</strong> Verifies a 2,420-byte NIST FIPS 204 ML-DSA-44 signature over the 320-byte domain-separated authorization struct onchain.
            </li>
            <li>
              <strong className="text-fg">CLI Independent Exit:</strong> Both direct positions and personal vaults can be exited directly against any Robinhood Chain RPC endpoint via{" "}
              <code className="qp-code">@qapitum/sdk</code> without this website.
            </li>
          </ul>
        </GlassCard>
      </div>
    </div>
  );
}
