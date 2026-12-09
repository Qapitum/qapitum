"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  Download,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Unlock,
  Upload,
} from "lucide-react";
import {
  createDeviceTransferEnvelope,
  generateDeviceTransferKemKeyPair,
  openDeviceTransferEnvelope,
  type EncryptedRecoveryBackupV1,
} from "@qapitum/crypto";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";
import { AppSubNav } from "@/components/layout/AppSubNav";
import { useQapitumApp } from "@/context/QapitumAppContext";

export default function AppSecurityPage() {
  const {
    pqKeyPair,
    activeKeyCodehash,
    backupEnvelope,
    backupConfirmed,
    onchainVault,
    lockActivePqKey,
    exportEncryptedKeyBackup,
    verifyBackupRestoreCheck,
    unlockStoredBackup,
    importEncryptedKeyBackup,
    generateFreshVaultIdentity,
  } = useQapitumApp();

  const [passphrase, setPassphrase] = useState<string>("");
  const [verifyPassphrase, setVerifyPassphrase] = useState<string>("");
  const [unlockPassphrase, setUnlockPassphrase] = useState<string>("");
  const [restoreJson, setRestoreJson] = useState<string>("");
  const [restorePassphrase, setRestorePassphrase] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);
  const [transferResult, setTransferResult] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleExportBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const envelope = await exportEncryptedKeyBackup(passphrase);
      const json = JSON.stringify(envelope, null, 2);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `qapitum-mldsa44-backup-${envelope.fingerprint.slice(2, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(
        "Encrypted backup sealed with Argon2id + AES-256-GCM and downloaded locally. Run the passphrase verification check below before binding an onchain vault."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to encrypt backup");
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyBackupCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await verifyBackupRestoreCheck(verifyPassphrase);
      setVerifyPassphrase("");
      setStatusMsg(
        "Local passphrase restore check passed. Recovery backup is verified for personal vault deployment."
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Restore check failed: check passphrase");
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      const parsed = JSON.parse(restoreJson) as EncryptedRecoveryBackupV1;
      await importEncryptedKeyBackup(parsed, restorePassphrase);
      setRestorePassphrase("");
      setStatusMsg("Restored and verified ML-DSA-44 keypair from Argon2id + AES-256-GCM backup.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Restore failed: check passphrase and JSON");
    } finally {
      setBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRestoreJson(text);
  };

  const handleVerifyMlKemTransfer = () => {
    if (!pqKeyPair) return;
    setErrorMsg(null);
    const targetDeviceKem = generateDeviceTransferKemKeyPair();
    const pkg = createDeviceTransferEnvelope(pqKeyPair, targetDeviceKem.publicKey);
    const recovered = openDeviceTransferEnvelope(pkg, targetDeviceKem, pqKeyPair.fingerprint);
    setTransferResult(
      `ML-KEM-768 encapsulation (${(pkg.kemCipherTextHex.length - 2) / 2} B ciphertext) + ML-DSA-44 sender signature verified. Recovered identical fingerprint ${recovered.fingerprint.slice(0, 18)}...`
    );
  };

  const displayedCodehash = onchainVault?.pkBlobCodehash ?? activeKeyCodehash ?? "0x";

  return (
    <div className="qp-container pt-8 pb-16">
      <AppSubNav />

      <div className="space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium tracking-tight text-fg">
            Post-Quantum Key Custody & Recovery Center
          </h1>
          <p className="text-sm text-fg-2 mt-1">
            Plaintext ML-DSA-44 secret keys exist strictly in volatile memory while unlocked and are never written to disk. Only Argon2id + AES-256-GCM encrypted envelopes are stored locally.
          </p>
        </div>

        {statusMsg ? (
          <div className="rounded-[10px] border border-ok/40 bg-ok-soft px-4 py-3 text-xs text-ok flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        ) : null}

        {errorMsg ? (
          <div className="rounded-[10px] border border-bad/40 bg-bad-soft px-4 py-3 text-xs text-bad">
            {errorMsg}
          </div>
        ) : null}

        {!pqKeyPair ? (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <p className="text-sm text-fg-2">
              No unlocked ML-DSA-44 keypair is currently loaded in session memory. Unlock a stored encrypted backup below, restore from JSON, or generate a fresh keypair for a personal vault.
            </p>
            {!onchainVault ? (
              <GlassButton variant="primary" onClick={generateFreshVaultIdentity}>
                <KeyRound className="w-4 h-4" />
                Generate Local ML-DSA-44 Keypair
              </GlassButton>
            ) : (
              <p className="text-xs text-gold">
                An existing onchain vault is selected ({onchainVault.vaultAddress}). Unlock or import its original encrypted backup below rather than generating a different key.
              </p>
            )}
          </GlassCard>
        ) : (
          <GlassCard tone="elevated" padding="lg" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-accent" />
                <h2 className="text-lg font-medium text-fg">Unlocked ML-DSA-44 Key (In-Memory)</h2>
              </div>
              <GlassBadge
                tone={backupConfirmed ? "mainnet" : backupEnvelope ? "amber" : "neutral"}
              >
                {backupConfirmed
                  ? "Backup Restore Verified"
                  : backupEnvelope
                    ? "Encrypted Backup Sealed (Verify Passphrase)"
                    : "Unbacked In-Memory Key"}
              </GlassBadge>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="text-fg-3 mb-1">Public Key Fingerprint (Keccak-256)</div>
                <HexDataPill value={pqKeyPair.fingerprint} headChars={14} tailChars={10} />
              </div>
              <div>
                <div className="text-fg-3 mb-1">20,545 B NTT pkBlob Codehash</div>
                <HexDataPill value={displayedCodehash} headChars={14} tailChars={10} />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <GlassButton variant="secondary" size="sm" onClick={lockActivePqKey}>
                <Lock className="w-3.5 h-3.5" />
                Zeroize & Lock Key in Memory
              </GlassButton>
              <GlassButton variant="secondary" size="sm" onClick={handleVerifyMlKemTransfer}>
                <Smartphone className="w-3.5 h-3.5" />
                Verify ML-KEM-768 Device Transfer Envelope
              </GlassButton>
            </div>

            {transferResult ? (
              <div className="rounded-[10px] bg-sunken border border-line p-3 text-xs font-mono text-accent">
                {transferResult}
              </div>
            ) : null}
          </GlassCard>
        )}

        {backupEnvelope && !pqKeyPair ? (
          <GlassCard padding="lg" className="space-y-4">
            <h3 className="text-base font-medium text-fg">
              Unlock Stored Encrypted Key Envelope
            </h3>
            <div className="rounded-[10px] border border-line bg-sunken p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
              <HexDataPill
                label="Fingerprint"
                value={backupEnvelope.fingerprint}
                headChars={12}
                tailChars={8}
              />
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  setBusy(true);
                  setErrorMsg(null);
                  void unlockStoredBackup(unlockPassphrase)
                    .then(() => {
                      setUnlockPassphrase("");
                      setStatusMsg("Unlocked stored ML-DSA-44 backup into memory.");
                    })
                    .catch((err) =>
                      setErrorMsg(err instanceof Error ? err.message : "Unlock failed")
                    )
                    .finally(() => setBusy(false));
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="password"
                  placeholder="Backup passphrase"
                  value={unlockPassphrase}
                  onChange={(e) => setUnlockPassphrase(e.target.value)}
                  className="qp-input text-xs !py-1.5 !w-48"
                />
                <GlassButton
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={unlockPassphrase.length < 12 || busy}
                >
                  <Unlock className="w-3.5 h-3.5" />
                  Unlock
                </GlassButton>
              </form>
            </div>
          </GlassCard>
        ) : null}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <GlassCard tone="obsidian" padding="lg" className="space-y-4">
            <h3 className="text-base font-medium text-fg">
              1. Seal & Download Argon2id + AES-256-GCM Backup
            </h3>
            <p className="text-xs text-fg-2">
              Encrypts your 2,560-byte ML-DSA-44 secret key locally with Argon2id key stretching and authenticated AES-256-GCM. Plaintext keys never leave your browser.
            </p>
            <form onSubmit={(e) => void handleExportBackup(e)} className="space-y-3">
              <input
                type="password"
                placeholder="Strong recovery passphrase (min 12 chars)"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                className="qp-input text-xs"
              />
              <GlassButton
                type="submit"
                variant="primary"
                size="md"
                disabled={!pqKeyPair || passphrase.length < 12 || busy}
                className="w-full"
              >
                <Download className="w-4 h-4" />
                {busy ? "Deriving Argon2id Key..." : "Encrypt & Download Recovery JSON"}
              </GlassButton>
            </form>

            {backupEnvelope && !backupConfirmed ? (
              <form
                onSubmit={(e) => void handleVerifyBackupCheck(e)}
                className="pt-4 border-t border-line space-y-2.5"
              >
                <div className="text-xs font-medium text-fg">
                  2. Verify Local Restore Before Vault Binding
                </div>
                <input
                  type="password"
                  placeholder="Re-enter passphrase to verify restore"
                  value={verifyPassphrase}
                  onChange={(e) => setVerifyPassphrase(e.target.value)}
                  className="qp-input text-xs"
                />
                <GlassButton
                  type="submit"
                  variant="secondary"
                  size="sm"
                  disabled={verifyPassphrase.length < 12 || busy}
                  className="w-full"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Verify Backup Decryption
                </GlassButton>
              </form>
            ) : null}
          </GlassCard>

          <GlassCard tone="obsidian" padding="lg" className="space-y-4">
            <h3 className="text-base font-medium text-fg">
              Restore From Encrypted Backup File or JSON
            </h3>
            <form onSubmit={(e) => void handleRestore(e)} className="space-y-3">
              <div>
                <label className="block text-[11px] text-fg-3 mb-1">
                  Load <code className="qp-code">.json</code> backup file (optional)
                </label>
                <input
                  type="file"
                  accept="application/json,.json"
                  onChange={(e) => void handleFileUpload(e)}
                  className="block w-full text-xs text-fg-2 file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border file:border-line file:bg-sunken file:text-xs file:font-medium file:text-fg hover:file:bg-surface"
                />
              </div>
              <textarea
                rows={3}
                placeholder='Paste {"format":"qapitum-pq-backup-v1", ...}'
                value={restoreJson}
                onChange={(e) => setRestoreJson(e.target.value)}
                className="qp-input font-mono text-[11px]"
              />
              <input
                type="password"
                placeholder="Backup passphrase"
                value={restorePassphrase}
                onChange={(e) => setRestorePassphrase(e.target.value)}
                className="qp-input text-xs"
              />
              <GlassButton
                type="submit"
                variant="secondary"
                size="md"
                disabled={!restoreJson.trim() || restorePassphrase.length < 12 || busy}
                className="w-full"
              >
                <Upload className="w-4 h-4" />
                {busy ? "Verifying Backup..." : "Decrypt & Restore ML-DSA-44 Key"}
              </GlassButton>
            </form>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
