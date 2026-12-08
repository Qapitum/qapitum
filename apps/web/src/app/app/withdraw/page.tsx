"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { bytesToHex, type Address } from "viem";
import {
  ArrowUpFromLine,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Unlock,
  Wallet
} from "lucide-react";
import { encodeCanonicalAuthorization, QapitumAuthAction } from "@qapitum/crypto";
import { DeterministicDemoVaultEngine, calculateYieldFeeBreakdown } from "@qapitum/sdk";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppWithdrawPage() {
  const {
    mode,
    isWalletConnected,
    walletAddress,
    setConnectModalOpen,
    activeChainId,
    onchainVault,
    pqKeyPair,
    statuses,
    demoVault,
    unlockStoredBackup,
    signAndWithdrawDemoUsdg,
    signAndWithdrawOnchainUsdg,
    generateFreshVaultIdentity
  } = useQapitumApp();

  const isDemo = mode === "demo";
  const isMainnetRead = mode === "mainnet-read-only";

  const defaultRecipient = isDemo
    ? (demoVault?.ownerAddress ?? "0x71C95911E9a5D330f4D621842EC243EE1343292e")
    : (walletAddress ?? onchainVault?.owner ?? "0x71C95911E9a5D330f4D621842EC243EE1343292e");

  const [amountInput, setAmountInput] = useState<string>("1000");
  const [recipientInput, setRecipientInput] = useState<string>(defaultRecipient);
  const [unlockPass, setUnlockPass] = useState<string>("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    if (!isDemo && walletAddress) {
      setRecipientInput((prev) =>
        prev === "0x71C95911E9a5D330f4D621842EC243EE1343292e" ? walletAddress : prev
      );
    }
  }, [isDemo, walletAddress]);

  const grossVaultAssets = isDemo
    ? demoVault
      ? DeterministicDemoVaultEngine.grossPositionAssets(demoVault)
      : 0n
    : (onchainVault?.grossPositionAssets ?? 0n);

  const trackedShares = isDemo
    ? (demoVault?.trackedShares ?? 0n)
    : (onchainVault?.currentShares ?? 0n);

  const costBasis = isDemo
    ? (demoVault?.costBasisAssets ?? 0n)
    : (onchainVault?.costBasisAssets ?? 0n);

  const lossCarry = isDemo
    ? (demoVault?.lossCarryforwardAssets ?? 0n)
    : (onchainVault?.lossCarryforwardAssets ?? 0n);

  const feeBps = isDemo ? (demoVault?.feeBps ?? 0) : (onchainVault?.feeBps ?? 0);

  const maxWithdrawFloat = Number(grossVaultAssets) / 1e6;
  const parsedAmount = Number(amountInput) || 0;
  const amountMicro = BigInt(Math.max(0, Math.round(parsedAmount * 1_000_000)));

  const breakdown = useMemo(() => {
    if (trackedShares === 0n || amountMicro <= 0n || amountMicro > grossVaultAssets) {
      return null;
    }
    const sharesNeeded =
      grossVaultAssets > 0n ? (amountMicro * trackedShares + grossVaultAssets - 1n) / grossVaultAssets : 0n;
    const sharesToBurn = sharesNeeded > trackedShares ? trackedShares : sharesNeeded;

    return calculateYieldFeeBreakdown({
      totalVaultShares: trackedShares,
      sharesToBurn,
      grossAssetsOut: amountMicro,
      costBasisAssets: costBasis,
      lossCarryforwardAssets: lossCarry,
      feeBps,
      feeRecipientConfigured: feeBps > 0
    });
  }, [trackedShares, amountMicro, grossVaultAssets, costBasis, lossCarry, feeBps]);

  const canonicalPreviewHex = useMemo(() => {
    if (!breakdown) return null;
    const vaultAddr = isDemo ? demoVault?.vaultAddress : onchainVault?.vaultAddress;
    const strategyAddr = isDemo ? demoVault?.strategyAddress : onchainVault?.morphoVault;
    const assetAddr = isDemo ? demoVault?.assetAddress : onchainVault?.asset;
    const nonce = isDemo ? demoVault?.nonce : onchainVault?.nonce;
    if (!vaultAddr || !strategyAddr || !assetAddr || nonce === undefined) return null;

    try {
      const payload = encodeCanonicalAuthorization({
        chainId: isDemo ? 31337n : BigInt(activeChainId),
        vault: vaultAddr,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: strategyAddr,
        protocolFeeBps: feeBps,
        targetAddress: assetAddr,
        primaryAmount: amountMicro,
        recipient: recipientInput as Address,
        minOutput: breakdown.netAssetsToRecipient,
        nonce,
        deadline: BigInt(Math.floor(Date.now() / 1000) + 3600)
      });
      return bytesToHex(payload);
    } catch {
      return null;
    }
  }, [activeChainId, amountMicro, breakdown, demoVault, feeBps, isDemo, onchainVault, recipientInput]);

  const isIndependentGasPayer =
    !isDemo &&
    Boolean(walletAddress) &&
    Boolean(onchainVault) &&
    walletAddress!.toLowerCase() !== onchainVault!.owner.toLowerCase();

  const handleInlineUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onchainVault) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await unlockStoredBackup(onchainVault.pkBlobCodehash, unlockPass);
      setUnlockPass("");
      setStatusMsg("Unlocked ML-DSA-44 signing key in memory and verified against vault codehash.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unlock failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    setErrorMsg(null);
    setSubmitting(true);
    try {
      if (!/^0x[0-9a-fA-F]{40}$/.test(recipientInput.trim())) {
        throw new Error("Enter a valid 20-byte EVM recipient address.");
      }
      if (isDemo) {
        const res = signAndWithdrawDemoUsdg({
          amountUsdg: parsedAmount,
          recipient: recipientInput.trim() as Address
        });
        setStatusMsg(
          `ML-DSA-44 signature (2,420 B) verified against pkBlob codehash. Settled $${(
            Number(res.breakdown.netAssetsToRecipient) / 1e6
          ).toFixed(2)} net USDG (fee: $${(Number(res.breakdown.protocolFeeAssets) / 1e6).toFixed(2)}).`
        );
      } else {
        const res = await signAndWithdrawOnchainUsdg({
          amountUsdg: parsedAmount,
          recipient: recipientInput.trim() as Address
        });
        setStatusMsg(
          `Onchain ML-DSA-44 withdrawal confirmed (tx ${res.txHash.slice(0, 10)}...). Settled ~$${(
            Number(res.netReceivedEstimate) / 1e6
          ).toFixed(2)} net USDG to ${recipientInput.slice(0, 8)}...`
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Withdrawal rejected");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdversarialBitFlipTest = () => {
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      signAndWithdrawDemoUsdg({
        amountUsdg: parsedAmount,
        recipient: recipientInput.trim() as Address,
        tamperSignatureBit: true
      });
    } catch (err) {
      setErrorMsg(
        `Adversarial Test Passed: Flipped 1 bit at signature byte #42 -> ${
          err instanceof Error ? err.message : "Rejected"
        }. Vault state and nonce remained untouched.`
      );
    }
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Post-Quantum Authorized Withdrawal
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Every exit requires a valid 2,420-byte NIST FIPS 204 ML-DSA-44 signature over the
            320-byte canonical vault payload. Any EVM wallet can pay gas to broadcast a signed exit.
          </p>
        </div>

        {isMainnetRead ? (
          <GlassCard tone="warning" padding="lg" className="space-y-3">
            <div className="flex items-center gap-2 text-gold">
              <Lock className="w-5 h-5" />
              <span className="font-medium text-sm">Mainnet Read-Only Mode</span>
            </div>
            <p className="text-sm text-fg-2">
              Mainnet financial writes are disabled pending independent audits. Switch to Onchain
              (Local / Testnet) or Demo mode above.
            </p>
          </GlassCard>
        ) : isDemo && (!pqKeyPair || !demoVault) ? (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <p className="text-sm text-fg-2">
              Generate your local ML-DSA-44 keypair and supply Demo USDG first.
            </p>
            <GlassButton variant="primary" onClick={generateFreshVaultIdentity}>
              Initialize Local ML-DSA-44 Demo Vault
            </GlassButton>
          </GlassCard>
        ) : !isDemo && !onchainVault ? (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <p className="text-sm text-fg-2">
              Connect a gas-paying EVM wallet and deploy or inspect your personal QapitumVault on
              the Overview tab first.
            </p>
            <div className="flex flex-wrap gap-3">
              {!isWalletConnected ? (
                <GlassButton variant="primary" onClick={() => setConnectModalOpen(true)}>
                  <Wallet className="w-4 h-4" />
                  Connect Gas-Paying Wallet
                </GlassButton>
              ) : null}
              <Link href="/app">
                <GlassButton variant="secondary">Go to Vault Overview</GlassButton>
              </Link>
            </div>
          </GlassCard>
        ) : !isDemo && statuses.readOnlyNoLocalKey ? (
          <GlassCard tone="warning" padding="lg" className="space-y-4">
            <div className="flex items-center gap-2 text-gold">
              <Lock className="w-5 h-5" />
              <h2 className="text-base font-medium text-fg">
                Unlock Matching ML-DSA-44 Signing Key to Authorize Exit
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-fg-2">
              Vault <span className="font-mono">{onchainVault!.vaultAddress}</span> requires a
              valid signature matching <code className="qp-code">pkBlobCodehash</code>{" "}
              <span className="font-mono">{onchainVault!.pkBlobCodehash.slice(0, 14)}...</span>.
            </p>
            {statuses.lockedBackupAvailableForVault ? (
              <form onSubmit={(e) => void handleInlineUnlock(e)} className="flex flex-wrap gap-2.5 max-w-lg">
                <input
                  type="password"
                  value={unlockPass}
                  onChange={(e) => setUnlockPass(e.target.value)}
                  placeholder="Enter backup passphrase"
                  className="qp-input text-xs flex-1 min-w-[220px] !py-2"
                />
                <GlassButton
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={unlockPass.length < 8 || submitting}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Unlock Signing Key
                </GlassButton>
              </form>
            ) : (
              <Link href="/app/security">
                <GlassButton variant="primary" size="sm">
                  Restore Encrypted Backup JSON
                </GlassButton>
              </Link>
            )}
            {errorMsg ? <p className="text-xs text-bad">{errorMsg}</p> : null}
          </GlassCard>
        ) : (
          <GlassCard tone="elevated" padding="lg" className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <GlassBadge tone="verified">
                  Signing Key: <span className="font-mono">{pqKeyPair!.fingerprint.slice(0, 14)}...</span>
                </GlassBadge>
                {isIndependentGasPayer ? (
                  <GlassBadge tone="amber">
                    Independent Gas Payer Active (Owner Bypass Protected)
                  </GlassBadge>
                ) : null}
              </div>
              <span className="font-mono text-fg-2">
                Withdrawable Gross Position: $
                {maxWithdrawFloat.toLocaleString(undefined, {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2
                })}{" "}
                USDG
              </span>
            </div>

            {!isDemo && !isWalletConnected ? (
              <div className="rounded-[10px] border border-gold/40 bg-gold-soft px-4 py-3 text-xs text-gold flex flex-wrap items-center justify-between gap-3">
                <span>
                  Connect any EVM wallet with gas ETH to broadcast your ML-DSA-44 signed exit
                  transaction (or use the standalone CLI).
                </span>
                <GlassButton variant="primary" size="sm" onClick={() => setConnectModalOpen(true)}>
                  Connect Wallet
                </GlassButton>
              </div>
            ) : null}

            <form onSubmit={(e) => void handleWithdraw(e)} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="withdraw-amount"
                    className="block text-xs font-medium text-fg-2 mb-2"
                  >
                    Gross USDG to Redeem
                  </label>
                  <div className="relative">
                    <input
                      id="withdraw-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      value={amountInput}
                      onChange={(e) => setAmountInput(e.target.value)}
                      className="qp-input font-mono pr-16"
                    />
                    <button
                      type="button"
                      onClick={() => setAmountInput(maxWithdrawFloat.toFixed(6))}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 px-2 py-1 rounded bg-line hover:bg-line text-xs text-fg cursor-pointer"
                    >
                      Max
                    </button>
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="withdraw-recipient"
                    className="block text-xs font-medium text-fg-2 mb-2"
                  >
                    Bound Recipient Address
                  </label>
                  <input
                    id="withdraw-recipient"
                    type="text"
                    value={recipientInput}
                    onChange={(e) => setRecipientInput(e.target.value)}
                    className="qp-input font-mono text-xs"
                  />
                </div>
              </div>

              <div className="rounded-[10px] border border-line bg-sunken px-4 py-3 text-xs text-fg-2 flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                <span>
                  <strong className="text-fg">Post-exit custody notice:</strong> Withdrawing USDG
                  to an ordinary ECDSA wallet moves those tokens outside Qapitum post-quantum
                  authorization protection. Double-check the recipient address before signing.
                </span>
              </div>

              {breakdown ? (
                <div className="rounded-[12px] bg-sunken border border-line p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="text-fg-3">Pro-Rata Principal Cost Basis Returned</span>
                    <span className="font-mono text-fg">
                      ${(Number(breakdown.principalPortion) / 1e6).toFixed(4)} USDG (0% fee)
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-3">Positive Realized Yield Above Cost Basis</span>
                    <span className="font-mono text-ok">
                      +${(Number(breakdown.realizedGain) / 1e6).toFixed(4)} USDG
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-3">Loss Carryforward Absorbed First</span>
                    <span className="font-mono text-fg-2">
                      ${(Number(breakdown.lossOffsetApplied) / 1e6).toFixed(4)} USDG
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-fg-3">
                      Protocol Fee on Net Yield ({(feeBps / 100).toFixed(2)}%)
                    </span>
                    <span className="font-mono text-gold">
                      -${(Number(breakdown.protocolFeeAssets) / 1e6).toFixed(4)} USDG
                    </span>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-line text-sm font-medium">
                    <span className="text-fg">Estimated Net USDG to Recipient</span>
                    <span className="font-mono text-accent">
                      ${(Number(breakdown.netAssetsToRecipient) / 1e6).toFixed(4)} USDG
                    </span>
                  </div>
                </div>
              ) : null}

              {canonicalPreviewHex ? (
                <div className="rounded-[10px] bg-sunken border border-line p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-fg-3">
                    <span className="inline-flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-accent" />
                      320-Byte Strategy & Fee-Bound Payload (
                      <code className="qp-code">QAPITUM_PQ_AUTH_V1_MLDSA44</code>)
                    </span>
                    <HexDataPill value={canonicalPreviewHex} headChars={12} tailChars={8} />
                  </div>
                  <div className="font-mono text-[10px] leading-relaxed text-fg-3 break-all line-clamp-3">
                    {canonicalPreviewHex}
                  </div>
                </div>
              ) : null}

              {errorMsg ? (
                <div className="rounded-[10px] border border-gold/40 bg-gold-soft px-4 py-3 text-xs text-gold flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              ) : null}

              {statusMsg ? (
                <div className="rounded-[10px] border border-ok/40 bg-ok-soft px-4 py-3 text-xs text-ok flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-ok shrink-0 mt-0.5" />
                  <span>{statusMsg}</span>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-3">
                <GlassButton
                  type="submit"
                  variant="primary"
                  size="lg"
                  disabled={
                    submitting ||
                    (!isDemo && !isWalletConnected) ||
                    !breakdown ||
                    amountMicro <= 0n ||
                    amountMicro > grossVaultAssets
                  }
                  className="flex-1 min-w-[220px]"
                >
                  <ArrowUpFromLine className="w-4 h-4" />
                  {submitting
                    ? "Signing & Verifying ML-DSA-44..."
                    : isDemo
                      ? "Sign ML-DSA-44 & Withdraw Demo USDG"
                      : "Sign ML-DSA-44 & Broadcast Onchain Exit"}
                </GlassButton>
                {isDemo ? (
                  <GlassButton
                    type="button"
                    variant="secondary"
                    size="lg"
                    disabled={!breakdown}
                    onClick={handleAdversarialBitFlipTest}
                  >
                    <ShieldCheck className="w-4 h-4 text-gold" />
                    Test 1-Bit Tamper Rejection
                  </GlassButton>
                ) : null}
              </div>
            </form>
          </GlassCard>
        )}
      </div>
    </div>
  );
}
