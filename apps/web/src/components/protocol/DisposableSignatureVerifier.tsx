"use client";

import React, { useState } from "react";
import { bytesToHex, type Hex } from "viem";
import { Play, ShieldCheck, ShieldX, Zap } from "lucide-react";
import { ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import {
  decodeCanonicalAuthorization,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signVaultAuthorization,
  verifyPqSignature,
  zeroizeBytes
} from "@qapitum/crypto";
import { GlassBadge, GlassButton, HexDataPill } from "@qapitum/ui";

interface VerificationSample {
  ephemeralFingerprint: Hex;
  pkBlobCodehash: Hex;
  payloadHex: Hex;
  signatureHex: Hex;
  verified: boolean;
  tampered: boolean;
  timingMs: number;
  summary: string;
}

export function DisposableSignatureVerifier() {
  const [sample, setSample] = useState<VerificationSample | null>(null);

  const executeDisposableRun = (flipSignatureBit: boolean) => {
    const t0 = performance.now();
    // Explicitly ephemeral disposable keypair; zeroized immediately after signing
    const disposable = generatePqKeyPair("ML-DSA-44");
    const prepared = prepareMlDsa44PkBlob(disposable.publicKey, disposable.seed);

    const signed = signVaultAuthorization(
      {
        chainId: 4663n,
        vault: "0x1111111111111111111111111111111111111111",
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
        protocolFeeBps: 0,
        targetAddress: ROBINHOOD_MAINNET_EXTERNAL.usdg.address,
        primaryAmount: 2_500_000_000n,
        recipient: "0x2222222222222222222222222222222222222222",
        minOutput: 2_500_000_000n,
        nonce: 1n,
        deadline: 1_900_000_000n
      },
      disposable.secretKey
    );

    const sigBytes = new Uint8Array(signed.signature);
    if (flipSignatureBit) {
      sigBytes[256] = (sigBytes[256] ?? 0) ^ 0x01;
    }

    const ok = verifyPqSignature(sigBytes, signed.message, disposable.publicKey, "ML-DSA-44");
    const decoded = decodeCanonicalAuthorization(signed.message);
    const t1 = performance.now();

    zeroizeBytes(disposable.secretKey);
    zeroizeBytes(disposable.seed);

    setSample({
      ephemeralFingerprint: disposable.fingerprint,
      pkBlobCodehash: prepared.codehash,
      payloadHex: signed.messageHex,
      signatureHex: bytesToHex(sigBytes),
      verified: ok,
      tampered: flipSignatureBit,
      timingMs: t1 - t0,
      summary: `Chain=${decoded.chainId.toString()} | Strategy=${decoded.strategyAddress.slice(0, 10)}... | Fee=${decoded.protocolFeeBps} bps | Amount=$${(Number(decoded.primaryAmount) / 1e6).toFixed(2)} USDG | Nonce=${decoded.nonce.toString()}`
    });
  };

  const parameters = [
    ["Key", "Disposable, zeroized after signing"],
    ["Action", "WITHDRAW_ASSETS · 2,500 USDG"],
    ["Strategy", "Steakhouse USDG · 0 bps"],
    ["Chain", "4663 · nonce 1"]
  ];

  return (
    <div className="qp-theme-dark qp-instrument overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 md:px-8 py-5 border-b border-line">
        <div className="flex flex-wrap items-center gap-2">
          <GlassBadge tone="verified">Disposable ephemeral key</GlassBadge>
          <GlassBadge tone="mainnet">NIST FIPS 204 ML-DSA-44</GlassBadge>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <GlassButton type="button" variant="primary" size="md" onClick={() => executeDisposableRun(false)}>
            <Play className="w-4 h-4" />
            Sign & Verify Valid Payload
          </GlassButton>
          <GlassButton type="button" variant="secondary" size="md" onClick={() => executeDisposableRun(true)}>
            <Zap className="w-4 h-4 text-gold" />
            Verify 1-Bit Tamper Rejection
          </GlassButton>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12">
        <dl className="lg:col-span-4 px-5 md:px-8 py-6 space-y-4 border-b lg:border-b-0 lg:border-r border-line">
          {parameters.map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-fg-3">{k}</dt>
              <dd className="mt-1 font-mono text-[12.5px] text-fg">{v}</dd>
            </div>
          ))}
        </dl>

        <div className="lg:col-span-8 px-5 md:px-8 py-6 min-h-[220px]" aria-live="polite">
          {sample ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  {sample.verified ? (
                    <ShieldCheck className="w-5 h-5 text-ok" aria-hidden="true" />
                  ) : (
                    <ShieldX className="w-5 h-5 text-bad" aria-hidden="true" />
                  )}
                  <span className={`text-[15px] ${sample.verified ? "text-ok" : "text-bad"}`}>
                    {sample.verified
                      ? `FIPS 204 Verification Passed in ${sample.timingMs.toFixed(1)} ms`
                      : `Tampered Signature Rejected in ${sample.timingMs.toFixed(1)} ms (1-bit flip at byte #256)`}
                  </span>
                </div>
                <HexDataPill label="pkBlob codehash" value={sample.pkBlobCodehash} headChars={10} tailChars={6} />
              </div>

              <div className="font-mono text-[12px] leading-relaxed text-accent break-words">{sample.summary}</div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 font-mono text-[11px]">
                <div className="rounded-[10px] bg-sunken border border-line p-3.5 space-y-1.5">
                  <div className="text-fg-3">320-byte canonical payload</div>
                  <div className="text-fg-2 break-all line-clamp-3">{sample.payloadHex}</div>
                </div>
                <div className="rounded-[10px] bg-sunken border border-line p-3.5 space-y-1.5">
                  <div className="text-fg-3">2,420-byte ML-DSA-44 signature</div>
                  <div className="text-fg-2 break-all line-clamp-3">{sample.signatureHex}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col justify-center gap-2 text-[14px] text-fg-3">
              <span className="font-mono text-[12px]">Ready</span>
              <p className="max-w-[440px] leading-relaxed">
                Sign a valid payload to watch it verify, then flip a single bit of the signature to watch the
                same check reject it. Nothing is stored or sent anywhere.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
