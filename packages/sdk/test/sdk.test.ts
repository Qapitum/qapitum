import { describe, expect, it } from "vitest";
import { createEncryptedBackup, generatePqKeyPair } from "@qapitum/crypto";
import {
  calculateYieldFeeBreakdown,
  DeterministicDemoVaultEngine,
  QapitumSupabaseCoordinator,
  QapitumVaultClient
} from "../src/index.js";

describe("@qapitum/sdk Yield Fee Accounting, Release Gates, Offline Resilience & Demo Engine", () => {
  it("computes exact 10% realized yield fee, 0% principal fee, and high-water loss recovery", () => {
    // 1. Positive yield: 1,000 USDG principal -> worth 1,100 USDG -> withdraw half (550 USDG gross)
    // principal = 500 USDG, gain = 50 USDG, 10% fee = 5 USDG, net = 545 USDG
    const resGain = calculateYieldFeeBreakdown({
      totalVaultShares: 1000n * 10n ** 18n,
      sharesToBurn: 500n * 10n ** 18n,
      grossAssetsOut: 550_000_000n,
      costBasisAssets: 1_000_000_000n,
      lossCarryforwardAssets: 0n,
      feeBps: 1000,
      feeRecipientConfigured: true
    });
    expect(resGain.principalPortion).toBe(500_000_000n);
    expect(resGain.realizedGain).toBe(50_000_000n);
    expect(resGain.protocolFeeAssets).toBe(5_000_000n);
    expect(resGain.netAssetsToRecipient).toBe(545_000_000n);

    // 2. Principal loss followed by recovery:
    const resLoss = calculateYieldFeeBreakdown({
      totalVaultShares: 1000n * 10n ** 18n,
      sharesToBurn: 500n * 10n ** 18n,
      grossAssetsOut: 450_000_000n,
      costBasisAssets: 1_000_000_000n,
      lossCarryforwardAssets: 0n,
      feeBps: 1000,
      feeRecipientConfigured: true
    });
    expect(resLoss.protocolFeeAssets).toBe(0n);
    expect(resLoss.nextLossCarryforwardAssets).toBe(50_000_000n);

    const resRecovery = calculateYieldFeeBreakdown({
      totalVaultShares: 500n * 10n ** 18n,
      sharesToBurn: 500n * 10n ** 18n,
      grossAssetsOut: 610_000_000n,
      costBasisAssets: resLoss.nextCostBasisAssets,
      lossCarryforwardAssets: resLoss.nextLossCarryforwardAssets,
      feeBps: 1000,
      feeRecipientConfigured: true
    });
    expect(resRecovery.realizedGain).toBe(110_000_000n);
    expect(resRecovery.lossOffsetApplied).toBe(50_000_000n);
    expect(resRecovery.chargeableGain).toBe(60_000_000n);
    expect(resRecovery.protocolFeeAssets).toBe(6_000_000n);
  });

  it("blocks Robinhood Chain Mainnet (4663) financial writes while pre-audit release gates are incomplete", () => {
    expect(() => QapitumVaultClient.assertWritePermitted(4663)).toThrow(/locked/i);
    expect(() => QapitumVaultClient.assertWritePermitted(31337)).not.toThrow();
    expect(() => QapitumVaultClient.assertWritePermitted(46630)).not.toThrow();
  });

  it("degrades gracefully when Supabase is unconfigured and rejects weak or plaintext backup payloads", async () => {
    const offlineCoord = new QapitumSupabaseCoordinator({});
    expect(offlineCoord.isConfigured).toBe(false);

    const kp = generatePqKeyPair("ML-DSA-44", new Uint8Array(32).fill(0x77));
    const validBackup = await createEncryptedBackup(
      kp,
      "StrongPassphrase#2026!",
      "interactive"
    );

    const res = await offlineCoord.uploadEncryptedBackup("user-1", "Laptop", validBackup);
    expect(res.syncedRemotely).toBe(false);
    expect(res.error).toContain("not configured");

    // Weak test-profile backup (m=1024 < 16384) MUST be rejected by client guard
    const weakBackup = await createEncryptedBackup(kp, "StrongPassphrase#2026!", "test");
    expect(() => QapitumSupabaseCoordinator.assertCiphertextOnlyEnvelope(weakBackup)).toThrow();
  });

  it("keeps protocol fees disabled (0 bps) by default while verifying exact 10% fee math when configured", () => {
    const kp = generatePqKeyPair("ML-DSA-44", new Uint8Array(32).fill(0x88));
    const owner = "0x00000000000000000000000000000000000A11cE" as const;

    const defaultState = DeterministicDemoVaultEngine.createInitialVault({
      ownerAddress: owner,
      publicKey: kp.publicKey,
      seed: kp.seed
    });
    expect(defaultState.feeBps).toBe(0);

    let state = DeterministicDemoVaultEngine.createInitialVault({
      ownerAddress: owner,
      publicKey: kp.publicKey,
      seed: kp.seed,
      feeBps: 1000
    });

    state = DeterministicDemoVaultEngine.deposit(state, 10_000_000_000n); // 10,000 USDG
    state = DeterministicDemoVaultEngine.simulateYieldBps(state, 1000); // +10% -> 11,000 USDG

    const signed = QapitumVaultClient.signWithdrawal({
      chainId: 31337n,
      vault: state.vaultAddress,
      strategyAddress: state.strategyAddress,
      protocolFeeBps: state.feeBps,
      assetAddress: state.assetAddress,
      assets: 1_100_000_000n,
      recipient: owner,
      minNetAssetsOut: 1_080_000_000n,
      nonce: state.nonce,
      deadline: 1_900_000_000n,
      secretKey: kp.secretKey
    });

    // Tampered signature MUST fail verification
    const badSig = new Uint8Array(signed.signature);
    badSig[10] = (badSig[10] ?? 0) ^ 0xff;
    expect(() =>
      DeterministicDemoVaultEngine.executeVerifiedWithdrawal({
        state,
        canonicalMessage: signed.message,
        pqSignature: badSig
      })
    ).toThrow(/verification failed/);

    // Valid signature succeeds and charges exact 10% on 100 USDG realized gain (= 10 USDG fee)
    const { nextState, breakdown } = DeterministicDemoVaultEngine.executeVerifiedWithdrawal({
      state,
      canonicalMessage: signed.message,
      pqSignature: signed.signature
    });
    expect(breakdown.protocolFeeAssets).toBe(10_000_000n);
    expect(breakdown.netAssetsToRecipient).toBe(1_090_000_000n);
    expect(nextState.nonce).toBe(2n);
  });
});
