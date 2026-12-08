"use client";

import React, { useState } from "react";
import { bytesToHex, type Hex } from "viem";
import { Cpu, Play, ShieldCheck, ShieldX, Zap } from "lucide-react";
import {
  ML_DSA_SPECS,
  ML_KEM_768_SPECS,
  QapitumAuthAction,
  createDeviceTransferEnvelope,
  decodeCanonicalAuthorization,
  encodeCanonicalAuthorization,
  generateDeviceTransferKemKeyPair,
  generatePqKeyPair,
  openDeviceTransferEnvelope,
  prepareMlDsa44PkBlob,
  signPqMessage,
  signVaultAuthorization,
  validateMlDsa44PublicKey,
  verifyPqSignature
} from "@qapitum/crypto";
import { GlassBadge, GlassButton, GlassCard, HexDataPill } from "@qapitum/ui";

interface LiveBenchMetrics {
  mlDsa44KeygenMs: number;
  mlDsa44PkBlobMs: number;
  mlDsa44SignMs: number;
  mlDsa44VerifyMs: number;
  mlDsa65KeygenMs: number;
  mlDsa65SignMs: number;
  mlDsa65VerifyMs: number;
  mlKem768RoundtripMs: number;
  largeLiftCoefficients: number;
  pkBlobCodehash: Hex;
}

export default function CryptoLabPage() {
  const [running, setRunning] = useState(false);
  const [metrics, setMetrics] = useState<LiveBenchMetrics | null>(null);
  const [sampleSigHex, setSampleSigHex] = useState<Hex | null>(null);
  const [samplePayloadHex, setSamplePayloadHex] = useState<Hex | null>(null);
  const [decodedSummary, setDecodedSummary] = useState<string | null>(null);
  const [tamperStatus, setTamperStatus] = useState<"untouched" | "valid" | "rejected">(
    "untouched"
  );

  const runLiveBrowserBenchmark = () => {
    setRunning(true);
    setTimeout(() => {
      const t0 = performance.now();
      const kp44 = generatePqKeyPair("ML-DSA-44");
      const t1 = performance.now();

      const pkValidation = validateMlDsa44PublicKey(kp44.publicKey, kp44.seed);
      const tBlob0 = performance.now();
      const prepared = prepareMlDsa44PkBlob(kp44.publicKey, kp44.seed);
      const tBlob1 = performance.now();

      const auth = {
        chainId: 4663n,
        vault: "0x1111111111111111111111111111111111111111" as const,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd" as const,
        protocolFeeBps: 0,
        targetAddress: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const,
        primaryAmount: 10_000_000_000n,
        recipient: "0x2222222222222222222222222222222222222222" as const,
        minOutput: 9_950_000_000n,
        nonce: 0n,
        deadline: 1_900_000_000n
      };

      const tSign44_0 = performance.now();
      const signed44 = signVaultAuthorization(auth, kp44.secretKey);
      const tSign44_1 = performance.now();

      const tVer44_0 = performance.now();
      const ok44 = verifyPqSignature(
        signed44.signature,
        signed44.message,
        kp44.publicKey,
        "ML-DSA-44"
      );
      const tVer44_1 = performance.now();

      const t65_0 = performance.now();
      const kp65 = generatePqKeyPair("ML-DSA-65");
      const t65_1 = performance.now();
      const msgBytes = encodeCanonicalAuthorization(auth);
      const sig65 = signPqMessage(msgBytes, kp65.secretKey, "ML-DSA-65");
      const t65_2 = performance.now();
      verifyPqSignature(sig65, msgBytes, kp65.publicKey, "ML-DSA-65");
      const t65_3 = performance.now();

      const tKem0 = performance.now();
      const kemKp = generateDeviceTransferKemKeyPair();
      const env = createDeviceTransferEnvelope(kp44, kemKp.publicKey);
      openDeviceTransferEnvelope(env, kemKp, kp44.fingerprint);
      const tKem1 = performance.now();

      const decoded = decodeCanonicalAuthorization(signed44.message);

      setMetrics({
        mlDsa44KeygenMs: t1 - t0,
        mlDsa44PkBlobMs: tBlob1 - tBlob0,
        mlDsa44SignMs: tSign44_1 - tSign44_0,
        mlDsa44VerifyMs: tVer44_1 - tVer44_0,
        mlDsa65KeygenMs: t65_1 - t65_0,
        mlDsa65SignMs: t65_2 - t65_1,
        mlDsa65VerifyMs: t65_3 - t65_2,
        mlKem768RoundtripMs: tKem1 - tKem0,
        largeLiftCoefficients: pkValidation.largeLiftCoefficients,
        pkBlobCodehash: prepared.codehash
      });
      setSampleSigHex(signed44.signatureHex);
      setSamplePayloadHex(signed44.messageHex);
      setDecodedSummary(
        `Action=WITHDRAW_ASSETS (${decoded.action}) | ChainId=${decoded.chainId.toString()} | Amount=${(Number(decoded.primaryAmount) / 1e6).toFixed(2)} USDG | Nonce=${decoded.nonce.toString()}`
      );
      setTamperStatus(ok44 ? "valid" : "rejected");
      setRunning(false);
    }, 20);
  };

  const runTamperSimulation = () => {
    const kp = generatePqKeyPair("ML-DSA-44");
    const auth = {
      chainId: 4663n,
      vault: "0x1111111111111111111111111111111111111111" as const,
      action: QapitumAuthAction.WITHDRAW_ASSETS,
      strategyAddress: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd" as const,
      protocolFeeBps: 0,
      targetAddress: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const,
      primaryAmount: 10_000_000_000n,
      recipient: "0x2222222222222222222222222222222222222222" as const,
      minOutput: 9_950_000_000n,
      nonce: 0n,
      deadline: 1_900_000_000n
    };
    const signed = signVaultAuthorization(auth, kp.secretKey);
    const corrupted = new Uint8Array(signed.signature);
    corrupted[512] = (corrupted[512] ?? 0) ^ 0x80;
    const valid = verifyPqSignature(corrupted, signed.message, kp.publicKey, "ML-DSA-44");
    setSampleSigHex(bytesToHex(corrupted));
    setSamplePayloadHex(signed.messageHex);
    setTamperStatus(valid ? "valid" : "rejected");
  };

  const dsa44 = ML_DSA_SPECS["ML-DSA-44"];
  const dsa65 = ML_DSA_SPECS["ML-DSA-65"];

  return (
    <div className="qp-container py-12 md:py-16 space-y-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-2 max-w-3xl">
          <div className="flex items-center gap-2">
            <GlassBadge tone="verified">NIST FIPS 204 & FIPS 203</GlassBadge>
            <GlassBadge tone="neutral">Live Client-Side Execution</GlassBadge>
          </div>
          <h1 className="text-3xl sm:text-4xl font-medium tracking-tight text-fg">
            Post-Quantum Cryptography Lab
          </h1>
          <p className="text-sm sm:text-base text-fg-2">
            Execute real NIST FIPS 204 ML-DSA-44 / ML-DSA-65 lattice signatures, 20,545-byte NTT
            pkBlob expansion, and ML-KEM-768 key encapsulation directly in your browser, paired
            with measured Cancun EVM gas benchmarks.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          <GlassButton
            variant="primary"
            size="lg"
            onClick={runLiveBrowserBenchmark}
            disabled={running}
          >
            <Play className="w-4 h-4" />
            {running ? "Running Lattice Suite..." : "Run Browser Benchmark"}
          </GlassButton>
          <GlassButton variant="secondary" size="lg" onClick={runTamperSimulation}>
            <Zap className="w-4 h-4 text-gold" />
            Flip 1 Signature Bit
          </GlassButton>
        </div>
      </div>

      {metrics ? (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <GlassCard tone="chromatic" padding="md" className="space-y-1">
            <div className="text-xs text-fg-2">ML-DSA-44 KeyGen + NTT Blob</div>
            <div className="text-2xl font-medium font-mono text-fg">
              {(metrics.mlDsa44KeygenMs + metrics.mlDsa44PkBlobMs).toFixed(2)} ms
            </div>
            <div className="text-[11px] text-fg-3">
              KeyGen {metrics.mlDsa44KeygenMs.toFixed(2)} ms · Blob{" "}
              {metrics.mlDsa44PkBlobMs.toFixed(2)} ms
            </div>
          </GlassCard>
          <GlassCard tone="elevated" padding="md" className="space-y-1">
            <div className="text-xs text-fg-2">ML-DSA-44 Sign / Verify</div>
            <div className="text-2xl font-medium font-mono text-accent">
              {metrics.mlDsa44SignMs.toFixed(2)} / {metrics.mlDsa44VerifyMs.toFixed(2)} ms
            </div>
            <div className="text-[11px] text-fg-3">
              Large-lift t1 coeffs: {metrics.largeLiftCoefficients}/1024 (non-degenerate)
            </div>
          </GlassCard>
          <GlassCard tone="elevated" padding="md" className="space-y-1">
            <div className="text-xs text-fg-2">ML-DSA-65 (Higher Security Tier)</div>
            <div className="text-2xl font-medium font-mono text-gold">
              {metrics.mlDsa65SignMs.toFixed(2)} / {metrics.mlDsa65VerifyMs.toFixed(2)} ms
            </div>
            <div className="text-[11px] text-fg-3">
              KeyGen {metrics.mlDsa65KeygenMs.toFixed(2)} ms · Sig 3,309 B
            </div>
          </GlassCard>
          <GlassCard tone="elevated" padding="md" className="space-y-1">
            <div className="text-xs text-fg-2">ML-KEM-768 Encaps + Decaps</div>
            <div className="text-2xl font-medium font-mono text-ok">
              {metrics.mlKem768RoundtripMs.toFixed(2)} ms
            </div>
            <div className="text-[11px] text-fg-3">
              Device-to-device key transfer envelope
            </div>
          </GlassCard>
        </div>
      ) : null}

      {samplePayloadHex && sampleSigHex ? (
        <GlassCard tone="obsidian" padding="lg" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {tamperStatus === "valid" ? (
                <ShieldCheck className="w-5 h-5 text-ok" />
              ) : (
                <ShieldX className="w-5 h-5 text-bad" />
              )}
              <span className="text-sm font-medium text-fg">
                {tamperStatus === "valid"
                  ? "FIPS 204 Verification Passed (Pure ML-DSA-44, Empty Context)"
                  : "Tampered Signature Rejected (Bit Flip at Byte #512 Invalidated Lattice Hint/Norm)"}
              </span>
            </div>
            {metrics ? (
              <HexDataPill label="pkBlob EXTCODEHASH" value={metrics.pkBlobCodehash} />
            ) : null}
          </div>

          {decodedSummary ? (
            <div className="text-xs font-mono text-accent">{decodedSummary}</div>
          ) : null}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-[11px] font-mono">
            <div className="rounded-[10px] bg-sunken border border-line p-3 space-y-1">
              <div className="text-fg-3">320-Byte Canonical Authorization Payload</div>
              <div className="text-fg-2 break-all">{samplePayloadHex}</div>
            </div>
            <div className="rounded-[10px] bg-sunken border border-line p-3 space-y-1">
              <div className="text-fg-3">2,420-Byte ML-DSA-44 Signature (Preview)</div>
              <div className="text-fg-2 break-all line-clamp-4">{sampleSigHex}</div>
            </div>
          </div>
        </GlassCard>
      ) : null}

      <GlassCard tone="elevated" padding="lg" className="space-y-4 overflow-x-auto">
        <div className="flex items-center gap-2">
          <Cpu className="w-5 h-5 text-accent" />
          <h2 className="text-lg font-medium text-fg">
            Parameter & Measured Cancun EVM Gas Matrix
          </h2>
        </div>

        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-line text-fg-3">
              <th className="py-2.5 pr-4">Scheme / Contract Operation</th>
              <th className="py-2.5 px-4">Standard</th>
              <th className="py-2.5 px-4">Public Key / Blob</th>
              <th className="py-2.5 px-4">Signature / Ciphertext</th>
              <th className="py-2.5 pl-4">Measured EVM Execution</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line font-mono text-fg-2">
            <tr>
              <td className="py-3 pr-4 font-sans font-medium text-fg">
                ML-DSA-44 Vault Withdraw (<code className="qp-code">withdrawAssets</code>)
              </td>
              <td className="py-3 px-4">NIST FIPS 204 (Cat {dsa44.nistSecurityCategory})</td>
              <td className="py-3 px-4">
                {dsa44.publicKeyBytes} B raw / {dsa44.pkBlobBytes} B NTT
              </td>
              <td className="py-3 px-4">{dsa44.signatureBytes} B</td>
              <td className="py-3 pl-4 text-accent">1,570,637 gas (verified onchain)</td>
            </tr>
            <tr>
              <td className="py-3 pr-4 font-sans font-medium text-fg">
                ML-DSA-44 Key Rotation (<code className="qp-code">rotatePqKey</code>)
              </td>
              <td className="py-3 px-4">NIST FIPS 204 (Cat {dsa44.nistSecurityCategory})</td>
              <td className="py-3 px-4">{dsa44.pkBlobBytes} B SSTORE2</td>
              <td className="py-3 px-4">{dsa44.signatureBytes} B</td>
              <td className="py-3 pl-4 text-accent">1,962,296 gas (canonical + verify)</td>
            </tr>
            <tr>
              <td className="py-3 pr-4 font-sans font-medium text-fg">
                Personal Vault Enrollment (<code className="qp-code">deployPkBlob</code> + <code className="qp-code">createVault</code>)
              </td>
              <td className="py-3 px-4">CREATE2 + PoP</td>
              <td className="py-3 px-4">20,545 B + 9,643 B vault</td>
              <td className="py-3 px-4">2,420 B enrollment PoP</td>
              <td className="py-3 pl-4 text-gold">5,002,809 + 4,142,437 gas (one-time)</td>
            </tr>
            <tr>
              <td className="py-3 pr-4 font-sans font-medium text-fg">
                ML-DSA-65 Higher-Security SDK Tier
              </td>
              <td className="py-3 px-4">NIST FIPS 204 (Cat {dsa65.nistSecurityCategory})</td>
              <td className="py-3 px-4">{dsa65.publicKeyBytes} B</td>
              <td className="py-3 px-4">{dsa65.signatureBytes} B</td>
              <td className="py-3 pl-4 text-fg-3">Client / offchain envelope tier</td>
            </tr>
            <tr>
              <td className="py-3 pr-4 font-sans font-medium text-fg">
                ML-KEM-768 Device Key Encapsulation
              </td>
              <td className="py-3 px-4">NIST {ML_KEM_768_SPECS.fipsStandard} (Cat 3)</td>
              <td className="py-3 px-4">{ML_KEM_768_SPECS.publicKeyBytes} B</td>
              <td className="py-3 px-4">{ML_KEM_768_SPECS.cipherTextBytes} B</td>
              <td className="py-3 pl-4 text-ok">Client-to-client E2EE key transfer</td>
            </tr>
          </tbody>
        </table>
      </GlassCard>
    </div>
  );
}
