"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowDownToLine, CheckCircle2, Coins, Lock, ShieldAlert, Wallet } from "lucide-react";
import { GlassBadge, GlassButton, GlassCard } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppDepositPage() {
  const {
    mode,
    isWalletConnected,
    setConnectModalOpen,
    deploymentConfig,
    onchainVault,
    walletOnchainUsdgBalance,
    pqKeyPair,
    statuses,
    demoVault,
    depositDemoUsdg,
    depositOnchainUsdg,
    mintTestnetUsdgOnchain,
    generateFreshVaultIdentity
  } = useQapitumApp();

  const [amountInput, setAmountInput] = useState<string>("5000");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const isDemo = mode === "demo";
  const isMainnetRead = mode === "mainnet-read-only";

  const walletAvailable = isDemo
    ? demoVault
      ? Number(demoVault.walletUsdgBalance) / 1e6
      : 0
    : Number(walletOnchainUsdgBalance) / 1e6;

  const parsedAmount = Number(amountInput) || 0;

  const isFirstOnchainDeposit =
    !isDemo &&
    Boolean(onchainVault) &&
    onchainVault!.costBasisAssets === 0n &&
    onchainVault!.currentShares === 0n;

  const blockedByUnverifiedBackup = isFirstOnchainDeposit && !statuses.recoveryVerified;

  const handleMintFaucet = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      await mintTestnetUsdgOnchain(5000);
      setStatusMsg("Minted 5,000 test USDG to your connected wallet.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Test USDG mint failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setSubmitting(true);
    try {
      if (parsedAmount <= 0) {
        throw new Error("Enter a positive USDG deposit amount.");
      }
      if (isDemo) {
        depositDemoUsdg(parsedAmount);
        setStatusMsg(
          `Supplied ${parsedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} simulated USDG into MorphoAdapter. Zero deposit fee charged; cost basis updated.`
        );
      } else {
        const txHash = await depositOnchainUsdg(parsedAmount);
        setStatusMsg(
          `Confirmed onchain deposit of ${parsedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })} USDG into your personal QapitumVault (tx ${txHash.slice(0, 10)}...).`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Deposit failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Supply USDG to Personal Vault
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Assets route directly through <code className="qp-code">MorphoAdapter</code> into the
            bound ERC-4626 lending vault using exact single-operation ERC-20 allowances. Deposits
            never incur entry fees.
          </p>
        </div>

        {isMainnetRead ? (
          <GlassCard tone="warning" padding="lg" className="space-y-3">
            <div className="flex items-center gap-2 text-gold">
              <Lock className="w-5 h-5" />
              <span className="font-medium text-sm">Mainnet Deposit Gate Locked</span>
            </div>
            <p className="text-sm text-fg-2">
              Robinhood Chain Mainnet (<code className="qp-code">4663</code>) financial writes are
              disabled until independent smart-contract and post-quantum verifier audits pass.
              Switch to Onchain (Local / Testnet) or Demo mode above.
            </p>
          </GlassCard>
        ) : isDemo && (!pqKeyPair || !demoVault) ? (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <p className="text-sm text-fg-2">
              Initialize your local ML-DSA-44 keypair and personal demo vault before supplying USDG
              so withdrawal custody is cryptographically bound from block zero.
            </p>
            <GlassButton variant="primary" onClick={generateFreshVaultIdentity}>
              Generate Local ML-DSA-44 Key & Enroll Demo Vault
            </GlassButton>
          </GlassCard>
        ) : !isDemo && (!isWalletConnected || !onchainVault) ? (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <p className="text-sm text-fg-2">
              {!isWalletConnected
                ? "Connect your EVM funding wallet first to supply USDG onchain."
                : "Deploy or load your personal QapitumVault on the Overview tab before supplying USDG."}
            </p>
            <div className="flex flex-wrap gap-3">
              {!isWalletConnected ? (
                <GlassButton variant="primary" onClick={() => setConnectModalOpen(true)}>
                  <Wallet className="w-4 h-4" />
                  Connect Wallet
                </GlassButton>
              ) : (
                <Link href="/app">
                  <GlassButton variant="primary">Complete Guided Vault Setup</GlassButton>
                </Link>
              )}
            </div>
          </GlassCard>
        ) : (
          <GlassCard tone="elevated" padding="lg" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <GlassBadge tone={isDemo ? "demo" : "verified"}>
                  0.00% Entry Fee · Exact ERC-20 Allowance Only
                </GlassBadge>
                {!isDemo && deploymentConfig.isTestnetFaucetToken ? (
                  <GlassButton
                    type="button"
                    variant="secondary"
                    size="sm"
                    disabled={submitting}
                    onClick={() => void handleMintFaucet()}
                  >
                    <Coins className="w-3.5 h-3.5" />
                    Mint 5,000 Test USDG (Faucet)
                  </GlassButton>
                ) : null}
              </div>
              <span className="font-mono text-fg-2">
                Available Wallet Balance: $
                {walletAvailable.toLocaleString(undefined, { minimumFractionDigits: 2 })} USDG
              </span>
            </div>

            {blockedByUnverifiedBackup ? (
              <div className="rounded-[10px] border border-gold/40 bg-gold-soft px-4 py-3 text-xs text-gold flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Verify your encrypted ML-DSA-44 recovery backup before making your first funded
                  onchain deposit.
                </span>
                <Link href="/app/security" className="underline font-medium shrink-0">
                  Verify Backup Now
                </Link>
              </div>
            ) : null}

            <form onSubmit={(e) => void handleDeposit(e)} className="space-y-5">
              <div>
                <label
                  htmlFor="deposit-amount"
                  className="block text-xs font-medium text-fg-2 mb-2"
                >
                  Supply Amount (USDG, 6 Decimals)
                </label>
                <div className="relative">
                  <input
                    id="deposit-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="qp-input font-mono text-lg pr-28"
                  />
                  <button
                    type="button"
                    onClick={() => setAmountInput(walletAvailable.toString())}
                    className="absolute right-3 top-1/2 -translate-y-1/2 px-2.5 py-1 rounded-lg bg-line hover:bg-line text-xs font-medium text-fg cursor-pointer"
                  >
                    Max
                  </button>
                </div>
              </div>

              <div className="rounded-[12px] bg-sunken border border-line p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-fg-3">Target Personal Vault</span>
                  <span className="font-mono text-fg">
                    {isDemo ? demoVault!.vaultAddress : onchainVault!.vaultAddress}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">Bound Strategy Contract</span>
                  <span className="font-mono text-fg">
                    {isDemo ? "Steakhouse USDG (Demo)" : onchainVault!.morphoVault}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">ERC-20 Allowance Scope</span>
                  <span className="font-mono text-ok">
                    Exact ${parsedAmount.toLocaleString(undefined, { minimumFractionDigits: 2 })}{" "}
                    USDG (never unlimited)
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-fg-3">Share Custody & Exit Gate</span>
                  <span className="font-mono text-accent">
                    Vault-held shares · Mandatory FIPS 204 ML-DSA-44
                  </span>
                </div>
              </div>

              {errorMsg ? (
                <div className="rounded-[10px] border border-bad/40 bg-bad-soft px-4 py-3 text-xs text-bad">
                  {errorMsg}
                </div>
              ) : null}

              {statusMsg ? (
                <div className="rounded-[10px] border border-ok/40 bg-ok-soft px-4 py-3 text-xs text-ok flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    {statusMsg}
                  </span>
                  <Link href="/app" className="underline font-medium shrink-0">
                    View Vault
                  </Link>
                </div>
              ) : null}

              <GlassButton
                type="submit"
                variant="primary"
                size="lg"
                disabled={
                  submitting ||
                  blockedByUnverifiedBackup ||
                  parsedAmount <= 0 ||
                  parsedAmount > walletAvailable
                }
                className="w-full"
              >
                <ArrowDownToLine className="w-4 h-4" />
                {submitting
                  ? "Confirming Allowance & Deposit..."
                  : isDemo
                    ? "Supply Demo USDG to Personal Vault"
                    : "Approve Exact Amount & Supply USDG Onchain"}
              </GlassButton>
            </form>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
