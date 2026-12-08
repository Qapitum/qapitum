"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Unlock,
  Wallet
} from "lucide-react";
import { DeterministicDemoVaultEngine, calculateYieldFeeBreakdown } from "@qapitum/sdk";
import { GlassBadge, GlassButton, GlassCard, GlassStatTile, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppOverviewPage() {
  const {
    mode,
    setMode,
    isWalletConnected,
    walletAddress,
    walletChainId,
    setConnectModalOpen,
    switchOrAddNetwork,
    activeChainId,
    deploymentConfig,
    discoveredVaults,
    selectedVaultAddress,
    selectVaultAddress,
    inspectManualVaultAddress,
    onchainVault,
    walletOnchainUsdgBalance,
    pqKeyPair,
    activeKeyCodehash,
    backupEnvelope,
    statuses,
    demoVault,
    liveTelemetry,
    generateFreshVaultIdentity,
    exportEncryptedKeyBackup,
    verifyBackupRestoreCheck,
    unlockStoredBackup,
    deployOnchainVault,
    simulateDemoYield
  } = useQapitumApp();

  const [manualVaultInput, setManualVaultInput] = useState<string>("");
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [backupPassphrase, setBackupPassphrase] = useState<string>("");
  const [verifyPassphrase, setVerifyPassphrase] = useState<string>("");
  const [unlockPassphrase, setUnlockPassphrase] = useState<string>("");
  const [onboardingMsg, setOnboardingMsg] = useState<string | null>(null);
  const [onboardingErr, setOnboardingErr] = useState<string | null>(null);
  const [busyStep, setBusyStep] = useState<boolean>(false);

  const isDemo = mode === "demo";
  const isMainnetRead = mode === "mainnet-read-only";

  // Unified metrics across Onchain vs Demo
  const grossAssets = isDemo
    ? demoVault
      ? DeterministicDemoVaultEngine.grossPositionAssets(demoVault)
      : 0n
    : (onchainVault?.grossPositionAssets ?? 0n);

  const costBasis = isDemo
    ? (demoVault?.costBasisAssets ?? 0n)
    : (onchainVault?.costBasisAssets ?? 0n);

  const trackedShares = isDemo
    ? (demoVault?.trackedShares ?? 0n)
    : (onchainVault?.currentShares ?? 0n);

  const lossCarryforward = isDemo
    ? (demoVault?.lossCarryforwardAssets ?? 0n)
    : (onchainVault?.lossCarryforwardAssets ?? 0n);

  const activeFeeBps = isDemo ? (demoVault?.feeBps ?? 0) : (onchainVault?.feeBps ?? 0);

  const unrealizedGain = grossAssets > costBasis ? grossAssets - costBasis : 0n;

  const estExitFee =
    trackedShares > 0n
      ? calculateYieldFeeBreakdown({
          totalVaultShares: trackedShares,
          sharesToBurn: trackedShares,
          grossAssetsOut: grossAssets,
          costBasisAssets: costBasis,
          lossCarryforwardAssets: lossCarryforward,
          feeBps: activeFeeBps,
          feeRecipientConfigured: activeFeeBps > 0
        }).protocolFeeAssets
      : 0n;

  const walletBalanceDisplay = isDemo
    ? (demoVault?.walletUsdgBalance ?? 0n)
    : walletOnchainUsdgBalance;

  const handleManualLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    try {
      await inspectManualVaultAddress(manualVaultInput);
      setManualVaultInput("");
    } catch (err) {
      setLookupError(err instanceof Error ? err.message : "Could not load vault at address");
    }
  };

  const handleCreateBackupInline = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingErr(null);
    setOnboardingMsg(null);
    setBusyStep(true);
    try {
      const env = await exportEncryptedKeyBackup(backupPassphrase);
      const json = JSON.stringify(env, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `qapitum-mldsa44-backup-${env.fingerprint.slice(2, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setOnboardingMsg(
        "Encrypted backup sealed and downloaded. Complete the quick passphrase check below to verify recovery."
      );
    } catch (err) {
      setOnboardingErr(err instanceof Error ? err.message : "Backup encryption failed");
    } finally {
      setBusyStep(false);
    }
  };

  const handleVerifyBackupInline = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnboardingErr(null);
    setOnboardingMsg(null);
    setBusyStep(true);
    try {
      await verifyBackupRestoreCheck(verifyPassphrase);
      setVerifyPassphrase("");
      setOnboardingMsg("Recovery backup verified locally. Your vault is ready for deployment and funding.");
    } catch (err) {
      setOnboardingErr(err instanceof Error ? err.message : "Passphrase verification failed");
    } finally {
      setBusyStep(false);
    }
  };

  const handleUnlockVaultKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onchainVault) return;
    setOnboardingErr(null);
    setOnboardingMsg(null);
    setBusyStep(true);
    try {
      await unlockStoredBackup(onchainVault.pkBlobCodehash, unlockPassphrase);
      setUnlockPassphrase("");
      setOnboardingMsg("ML-DSA-44 signing key unlocked and matched against onchain pkBlob codehash.");
    } catch (err) {
      setOnboardingErr(err instanceof Error ? err.message : "Failed to unlock encrypted backup");
    } finally {
      setBusyStep(false);
    }
  };

  const handleDeployVault = async () => {
    setOnboardingErr(null);
    setOnboardingMsg(null);
    setBusyStep(true);
    try {
      const addr = await deployOnchainVault();
      setOnboardingMsg(`Personal QapitumVault deployed and verified at ${addr}.`);
    } catch (err) {
      setOnboardingErr(err instanceof Error ? err.message : "Vault deployment failed");
    } finally {
      setBusyStep(false);
    }
  };

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Personal USDG Yield Vault
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Non-custodial vault routing into Morpho with mandatory NIST FIPS 204 ML-DSA-44 exit
            authorization.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {isDemo && !pqKeyPair ? (
            <GlassButton variant="primary" onClick={generateFreshVaultIdentity}>
              <KeyRound className="w-4 h-4" />
              Initialize Local ML-DSA-44 Demo Vault
            </GlassButton>
          ) : statuses.vaultDeployed ? (
            <>
              <Link href="/app/deposit">
                <GlassButton variant="primary" size="sm">
                  <ArrowDownToLine className="w-4 h-4" />
                  Deposit USDG
                </GlassButton>
              </Link>
              <Link href="/app/withdraw">
                <GlassButton variant="secondary" size="sm">
                  <ArrowUpFromLine className="w-4 h-4" />
                  PQ Withdraw
                </GlassButton>
              </Link>
            </>
          ) : null}
        </div>
      </div>

      {isMainnetRead ? (
        <GlassCard tone="warning" padding="md" className="mb-6 flex items-start gap-3">
          <Lock className="w-5 h-5 text-gold shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-gold">
            <strong className="font-medium text-fg">
              Robinhood Chain Mainnet Read-Only Gate Active:
            </strong>{" "}
            Live market telemetry below is read directly from Chain ID 4663, while financial
            deposits and vault deployments remain hard-gated off pending independent audit signoff.
            Switch to <strong>Onchain</strong> (Local / Testnet) or <strong>Demo</strong> in the bar
            above to test ML-DSA-44 vault flows.
          </div>
        </GlassCard>
      ) : null}

      {/* Security & Onboarding Status Strip */}
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <GlassBadge tone={isDemo ? "demo" : statuses.walletConnected ? "mainnet" : "neutral"}>
          {isDemo
            ? "Simulated Demo Sandbox"
            : statuses.walletConnected
              ? "1. Wallet Connected"
              : "1. Wallet Disconnected"}
        </GlassBadge>
        <GlassBadge tone={statuses.localSigningKeyUnlocked ? "verified" : "neutral"}>
          {statuses.localSigningKeyUnlocked ? "2. PQ Key Active in Memory" : "2. PQ Key Not Loaded"}
        </GlassBadge>
        <GlassBadge tone={statuses.recoveryVerified ? "mainnet" : backupEnvelope ? "amber" : "neutral"}>
          {statuses.recoveryVerified
            ? "3. Backup Restore Verified"
            : backupEnvelope
              ? "3. Backup Created (Verify Pending)"
              : "3. Backup Required"}
        </GlassBadge>
        <GlassBadge tone={statuses.vaultDeployed ? "mainnet" : "neutral"}>
          {statuses.vaultDeployed ? "4. Personal Vault Active" : "4. Vault Not Deployed"}
        </GlassBadge>
      </div>

      {onboardingMsg ? (
        <div className="mb-6 rounded-[10px] border border-ok/40 bg-ok-soft px-4 py-3 text-xs text-ok flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{onboardingMsg}</span>
        </div>
      ) : null}

      {onboardingErr ? (
        <div className="mb-6 rounded-[10px] border border-bad/40 bg-bad-soft px-4 py-3 text-xs text-bad flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>{onboardingErr}</span>
        </div>
      ) : null}

      {/* ONCHAIN ONBOARDING & DISCOVERY */}
      {!isDemo && !isMainnetRead ? (
        <div className="space-y-6 mb-8">
          {/* Vault Selector / Manual Vault Lookup Bar */}
          <GlassCard padding="md" className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium text-fg-3">Onchain Vault Discovery</div>
              {discoveredVaults.length > 0 ? (
                <div className="flex flex-wrap items-center gap-2">
                  {discoveredVaults.map((v, idx) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => selectVaultAddress(v)}
                      className={`h-8 px-3 rounded-[6px] font-mono text-xs border cursor-pointer ${
                        selectedVaultAddress === v
                          ? "bg-accent-soft border-accent/40 text-accent font-medium"
                          : "bg-sunken border-line text-fg-2 hover:text-fg"
                      }`}
                    >
                      Vault #{idx + 1}: {v.slice(0, 8)}...{v.slice(-4)}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-fg-2">
                  {isWalletConnected
                    ? "No vaults discovered for this wallet on the active factory yet. Deploy one below or inspect a known vault address."
                    : "Connect a wallet to automatically discover personal vaults via QapitumVaultFactory, or inspect any vault address."}
                </p>
              )}
            </div>

            <form onSubmit={handleManualLookup} className="flex items-center gap-2 shrink-0">
              <input
                type="text"
                value={manualVaultInput}
                onChange={(e) => setManualVaultInput(e.target.value)}
                placeholder="Inspect vault 0x..."
                aria-label="Inspect vault address"
                className="qp-input font-mono text-xs !py-2 !w-52"
              />
              <GlassButton type="submit" variant="secondary" size="sm" disabled={!manualVaultInput.trim()}>
                <Search className="w-3.5 h-3.5" />
                Load
              </GlassButton>
            </form>
          </GlassCard>
          {lookupError ? <p className="text-xs text-bad -mt-3">{lookupError}</p> : null}

          {/* READ-ONLY VAULT BANNER WHEN VAULT EXISTS ONCHAIN WITHOUT MATCHING LOCAL KEY */}
          {statuses.readOnlyNoLocalKey && onchainVault ? (
            <GlassCard tone="warning" padding="lg" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-gold">
                  <Lock className="w-5 h-5" />
                  <h2 className="text-base sm:text-lg font-medium text-fg">
                    Read-Only Vault Mode: Matching ML-DSA-44 Signing Key Required for Exit
                  </h2>
                </div>
                <GlassBadge tone="amber">Read-Only View</GlassBadge>
              </div>
              <p className="text-xs sm:text-sm text-fg-2 leading-relaxed">
                This onchain vault is permanently bound to <code className="qp-code">pkBlobCodehash</code>{" "}
                <span className="font-mono">{onchainVault.pkBlobCodehash.slice(0, 14)}...</span>. Do{" "}
                <strong>not</strong> generate a new keypair for an existing vault: unlock or restore
                your encrypted backup JSON to sign withdrawals from any gas-paying wallet.
              </p>
              {statuses.lockedBackupAvailableForVault ? (
                <form onSubmit={handleUnlockVaultKey} className="flex flex-wrap items-center gap-2.5 max-w-lg">
                  <input
                    type="password"
                    value={unlockPassphrase}
                    onChange={(e) => setUnlockPassphrase(e.target.value)}
                    placeholder="Enter backup passphrase to unlock key"
                    className="qp-input text-xs flex-1 min-w-[220px] !py-2"
                  />
                  <GlassButton
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={unlockPassphrase.length < 8 || busyStep}
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    Unlock Signing Key
                  </GlassButton>
                </form>
              ) : (
                <div>
                  <Link href="/app/security">
                    <GlassButton variant="primary" size="sm">
                      Restore Encrypted Backup JSON
                    </GlassButton>
                  </Link>
                </div>
              )}
            </GlassCard>
          ) : null}

          {/* GUIDED ONCHAIN ONBOARDING STEPS WHEN NO VAULT IS DEPLOYED YET */}
          {!onchainVault ? (
            <GlassCard tone="chromatic" padding="lg" className="space-y-6">
              <div className="space-y-1">
                <p className="qp-eyebrow">Guided Onchain Onboarding</p>
                <h2 className="text-xl sm:text-2xl font-medium text-fg">
                  Open Your Post-Quantum Protected USDG Vault
                </h2>
                <p className="text-sm text-fg-2 max-w-2xl">
                  Follow each step in order. Plaintext post-quantum keys never touch browser disk or
                  external servers: only Argon2id + AES-256-GCM encrypted backups are stored.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Step 1: Wallet & Network */}
                <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-fg-3">Step 1 · Funding Wallet & Network</span>
                    <GlassBadge
                      tone={
                        isWalletConnected && walletChainId === activeChainId ? "mainnet" : "amber"
                      }
                    >
                      {isWalletConnected && walletChainId === activeChainId ? "Ready" : "Action Needed"}
                    </GlassBadge>
                  </div>
                  {!isWalletConnected ? (
                    <>
                      <p className="text-xs text-fg-2">
                        Connect MetaMask, Rabby, or another EIP-6963 EVM wallet to fund deposits and
                        pay network gas.
                      </p>
                      <GlassButton
                        variant="primary"
                        size="sm"
                        onClick={() => setConnectModalOpen(true)}
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        Connect Wallet
                      </GlassButton>
                    </>
                  ) : walletChainId !== activeChainId ? (
                    <>
                      <p className="text-xs text-fg-2">
                        Connected wallet <span className="font-mono">{walletAddress?.slice(0, 8)}...</span> is on
                        Chain ID <code className="qp-code">{walletChainId}</code>. Switch to{" "}
                        {deploymentConfig.chainName} ({activeChainId}).
                      </p>
                      <GlassButton
                        variant="primary"
                        size="sm"
                        onClick={() => void switchOrAddNetwork(activeChainId)}
                      >
                        Switch to {deploymentConfig.chainName}
                      </GlassButton>
                    </>
                  ) : (
                    <div className="text-xs text-fg-2 space-y-1">
                      <div>
                        Connected: <span className="font-mono text-fg">{walletAddress}</span>
                      </div>
                      <div>
                        Target Network: <span className="font-medium text-fg">{deploymentConfig.chainName} ({activeChainId})</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Activate PQ Key */}
                <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-fg-3">Step 2 · Activate ML-DSA-44 Protection</span>
                    <GlassBadge tone={pqKeyPair ? "mainnet" : "neutral"}>
                      {pqKeyPair ? "Generated" : "Pending"}
                    </GlassBadge>
                  </div>
                  {!pqKeyPair ? (
                    <>
                      <p className="text-xs text-fg-2">
                        Generates an independent NIST FIPS 204 ML-DSA-44 keypair via WebCrypto CSPRNG
                        and validates all 1,024 lattice coefficients.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <GlassButton
                          variant="primary"
                          size="sm"
                          onClick={generateFreshVaultIdentity}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          Activate Post-Quantum Key
                        </GlassButton>
                        <Link href="/app/security">
                          <GlassButton variant="secondary" size="sm">
                            Import Backup
                          </GlassButton>
                        </Link>
                      </div>
                    </>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      <div className="text-fg-2">Key Fingerprint & NTT Codehash ready in memory:</div>
                      <HexDataPill value={activeKeyCodehash ?? pqKeyPair.fingerprint} headChars={12} tailChars={8} />
                    </div>
                  )}
                </div>

                {/* Step 3: Secure & Verify Encrypted Backup */}
                <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-fg-3">Step 3 · Encrypted Backup & Restore Check</span>
                    <GlassBadge tone={statuses.recoveryVerified ? "mainnet" : backupEnvelope ? "amber" : "neutral"}>
                      {statuses.recoveryVerified ? "Verified" : backupEnvelope ? "Verify Restore" : "Pending"}
                    </GlassBadge>
                  </div>
                  {!pqKeyPair ? (
                    <p className="text-xs text-fg-3">Activate your ML-DSA-44 key in Step 2 first.</p>
                  ) : !backupEnvelope ? (
                    <form onSubmit={handleCreateBackupInline} className="space-y-2">
                      <p className="text-xs text-fg-2">
                        Seal your key with Argon2id + AES-256-GCM. If you lose this backup and
                        passphrase, Qapitum cannot recover your vault.
                      </p>
                      <input
                        type="password"
                        placeholder="Passphrase (min 12 chars)"
                        value={backupPassphrase}
                        onChange={(e) => setBackupPassphrase(e.target.value)}
                        className="qp-input text-xs !py-2"
                      />
                      <GlassButton
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={backupPassphrase.length < 12 || busyStep}
                      >
                        <Download className="w-3.5 h-3.5" />
                        Encrypt & Save Backup
                      </GlassButton>
                    </form>
                  ) : !statuses.recoveryVerified ? (
                    <form onSubmit={handleVerifyBackupInline} className="space-y-2">
                      <p className="text-xs text-fg-2">
                        Mandatory safety check: re-enter your passphrase once to verify local backup
                        decryption before funding a vault.
                      </p>
                      <input
                        type="password"
                        placeholder="Re-enter backup passphrase to verify"
                        value={verifyPassphrase}
                        onChange={(e) => setVerifyPassphrase(e.target.value)}
                        className="qp-input text-xs !py-2"
                      />
                      <GlassButton
                        type="submit"
                        variant="primary"
                        size="sm"
                        disabled={verifyPassphrase.length < 12 || busyStep}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Verify Backup Restore
                      </GlassButton>
                    </form>
                  ) : (
                    <p className="text-xs text-ok">
                      Encrypted backup sealed and restore-verified locally. Zero plaintext keys on disk.
                    </p>
                  )}
                </div>

                {/* Step 4: Deploy Personal Vault */}
                <div className="rounded-[10px] border border-line bg-sunken p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-fg-3">Step 4 · Deploy Personal Vault</span>
                    <GlassBadge
                      tone={deploymentConfig.factoryAddress ? "verified" : "amber"}
                    >
                      {deploymentConfig.factoryAddress ? "Factory Ready" : "No Factory"}
                    </GlassBadge>
                  </div>
                  {!deploymentConfig.factoryAddress ? (
                    <div className="space-y-2 text-xs text-fg-2">
                      <p>
                        Qapitum contracts are not yet deployed on {deploymentConfig.chainName}. Configure
                        a local Anvil factory in Wallet Settings or test in Demo mode.
                      </p>
                      <div className="flex gap-2">
                        <GlassButton
                          variant="secondary"
                          size="sm"
                          onClick={() => setConnectModalOpen(true)}
                        >
                          Configure Endpoint
                        </GlassButton>
                        <GlassButton variant="ghost" size="sm" onClick={() => setMode("demo")}>
                          Switch to Demo
                        </GlassButton>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5 text-xs text-fg-2">
                      <p>
                        Deploys your 20,545 B NTT <code className="qp-code">pkBlob</code> (~5.00M gas) and
                        deterministic <code className="qp-code">CREATE2</code> personal vault (~4.14M gas, 0%
                        default fee).
                      </p>
                      <GlassButton
                        variant="primary"
                        size="sm"
                        disabled={
                          !isWalletConnected ||
                          walletChainId !== activeChainId ||
                          !pqKeyPair ||
                          !statuses.recoveryVerified ||
                          busyStep
                        }
                        onClick={() => void handleDeployVault()}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        {busyStep ? "Deploying Onchain..." : "Deploy Personal QapitumVault"}
                      </GlassButton>
                    </div>
                  )}
                </div>
              </div>
            </GlassCard>
          ) : null}
        </div>
      ) : null}

      {/* DEMO MODE EMPTY ONBOARDING CARD */}
      {isDemo && (!pqKeyPair || !demoVault) ? (
        <GlassCard tone="chromatic" padding="lg" className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <GlassBadge tone="demo">Simulated Balances · Real FIPS 204 Crypto</GlassBadge>
            <GlassBadge tone="neutral">Zero Plaintext Server Keys</GlassBadge>
          </div>
          <h2 className="text-xl sm:text-2xl font-medium text-fg">
            Generate Your Post-Quantum Vault Signing Key
          </h2>
          <p className="max-w-2xl text-sm leading-relaxed text-fg-2">
            Qapitum generates an independent NIST FIPS 204 ML-DSA-44 keypair locally in your browser
            using WebCrypto CSPRNG, validates centred-lift non-degeneracy across all 1,024 t1
            lattice coefficients, and prepares your 20,545-byte NTT pkBlob for deterministic CREATE2
            vault enrollment.
          </p>
          <div className="flex flex-wrap gap-3">
            <GlassButton variant="primary" size="lg" onClick={generateFreshVaultIdentity}>
              <Sparkles className="w-4 h-4" />
              Generate Local ML-DSA-44 Key & Enroll Demo Vault
            </GlassButton>
            <GlassButton variant="secondary" size="lg" onClick={() => setConnectModalOpen(true)}>
              <Wallet className="w-4 h-4" />
              Connect Real EVM Wallet Instead
            </GlassButton>
          </div>
        </GlassCard>
      ) : null}

      {/* ACTIVE VAULT DASHBOARD (ONCHAIN OR DEMO) */}
      {(isDemo && demoVault) || (!isDemo && onchainVault) ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <GlassStatTile
              label="Gross Vault Position"
              value={`$${(Number(grossAssets) / 1e6).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}`}
              unit="USDG"
              caption={`Principal cost basis: $${(Number(costBasis) / 1e6).toFixed(2)} USDG${
                !isDemo && onchainVault && onchainVault.idleVaultAssets > 0n
                  ? ` · Idle: $${(Number(onchainVault.idleVaultAssets) / 1e6).toFixed(2)}`
                  : ""
              }`}
              accent="sapphire"
            />
            <GlassStatTile
              label="Net Accrued Yield"
              value={`+$${(Number(unrealizedGain) / 1e6).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}`}
              unit="USDG"
              caption={`Active protocol fee (${(activeFeeBps / 100).toFixed(1)}%): $${(
                Number(estExitFee) / 1e6
              ).toFixed(2)} USDG`}
              accent="emerald"
            />
            <GlassStatTile
              label={isDemo ? "Demo Wallet Balance" : "Connected Wallet USDG"}
              value={`$${(Number(walletBalanceDisplay) / 1e6).toLocaleString(undefined, {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
              })}`}
              unit={isDemo ? "tUSDG" : "USDG"}
              caption={
                isDemo
                  ? "Simulated browser faucet balance"
                  : isWalletConnected
                    ? `Chain ${activeChainId} wallet balance`
                    : "Connect wallet to view balance"
              }
            />
            <GlassStatTile
              label="Live Morpho Reference APY"
              value={
                liveTelemetry && liveTelemetry.netApyPercent !== null
                  ? `${liveTelemetry.netApyPercent.toFixed(2)}%`
                  : "Unavailable"
              }
              caption={
                liveTelemetry && liveTelemetry.netApyPercent !== null
                  ? "Steakhouse USDG (Chain 4663), variable"
                  : "Live read pending or unavailable. No fallback shown."
              }
              accent="amber"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <GlassCard
              tone="elevated"
              padding="lg"
              className={isDemo ? "lg:col-span-7 space-y-4" : "lg:col-span-12 space-y-4"}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-medium text-fg">Cryptographic Vault Binding</h2>
                <div className="flex flex-wrap gap-2">
                  <GlassBadge tone={statuses.localKeyMatchesVault ? "mainnet" : "amber"}>
                    {statuses.localKeyMatchesVault
                      ? "Local PQ Key Verified Against Vault"
                      : "Read-Only (Key Locked)"}
                  </GlassBadge>
                  <GlassBadge tone={statuses.recoveryVerified ? "mainnet" : "amber"}>
                    {statuses.recoveryVerified ? "Backup Restore Verified" : "Backup Unverified"}
                  </GlassBadge>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="space-y-1.5">
                  <span className="text-fg-3">Personal Vault (CREATE2)</span>
                  <div>
                    <HexDataPill
                      value={
                        isDemo
                          ? demoVault!.vaultAddress
                          : onchainVault!.vaultAddress
                      }
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-fg-3">20,545 B pkBlob Data Contract</span>
                  <div>
                    <HexDataPill
                      value={isDemo ? demoVault!.pkBlobAddress : onchainVault!.pkBlob}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-fg-3">Pinned EXTCODEHASH</span>
                  <div>
                    <HexDataPill
                      value={
                        isDemo ? demoVault!.pkBlobCodehash : onchainVault!.pkBlobCodehash
                      }
                      headChars={10}
                      tailChars={8}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <span className="text-fg-3">Next Authorization Nonce</span>
                  <div className="font-mono text-sm font-medium text-fg pt-1">
                    Nonce #{(isDemo ? demoVault!.nonce : onchainVault!.nonce).toString()} · Loss
                    Carry: ${(Number(lossCarryforward) / 1e6).toFixed(2)}
                  </div>
                </div>
              </div>

              {!statuses.recoveryVerified ? (
                <div className="pt-2">
                  <Link href="/app/security">
                    <GlassButton variant="secondary" size="sm">
                      Create & Verify Argon2id + AES-256-GCM Recovery Backup
                    </GlassButton>
                  </Link>
                </div>
              ) : null}
            </GlassCard>

            {isDemo && demoVault ? (
              <GlassCard tone="obsidian" padding="lg" className="lg:col-span-5 space-y-4">
                <h2 className="text-lg font-medium text-fg">Demo Morpho Share Return Controls</h2>
                <p className="text-xs leading-relaxed text-fg-2">
                  In Simulated Demo mode, accrue positive Morpho lending yield or simulate a market
                  drawdown to verify Qapitum&apos;s high-water loss carryforward math before signing
                  an ML-DSA-44 withdrawal.
                </p>
                <div className="flex flex-wrap gap-2.5 pt-1">
                  <GlassButton
                    variant="secondary"
                    size="sm"
                    disabled={demoVault.trackedShares === 0n}
                    onClick={() => simulateDemoYield(250)}
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-ok" />
                    Accrue +2.50% Yield
                  </GlassButton>
                  <GlassButton
                    variant="secondary"
                    size="sm"
                    disabled={demoVault.trackedShares === 0n}
                    onClick={() => simulateDemoYield(1000)}
                  >
                    <TrendingUp className="w-3.5 h-3.5 text-ok" />
                    Accrue +10.00% Yield
                  </GlassButton>
                  <GlassButton
                    variant="secondary"
                    size="sm"
                    disabled={demoVault.trackedShares === 0n}
                    onClick={() => simulateDemoYield(-500)}
                  >
                    <TrendingDown className="w-3.5 h-3.5 text-bad" />
                    Simulate -5.00% Drawdown
                  </GlassButton>
                </div>
              </GlassCard>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
