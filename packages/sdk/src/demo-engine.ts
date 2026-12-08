import { keccak256, toHex, type Address, type Hex } from "viem";
import { QAPITUM_FEE_POLICY, ROBINHOOD_MAINNET_EXTERNAL } from "@qapitum/config";
import {
  decodeCanonicalAuthorization,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  verifyPqSignature
} from "@qapitum/crypto";
import { calculateYieldFeeBreakdown, type YieldFeeBreakdown } from "./vault-client.js";

export interface DemoActivityRecord {
  id: string;
  timestamp: string;
  type: "vault_enrolled" | "deposited" | "yield_accrued" | "withdrawn" | "pq_key_rotated";
  summary: string;
  assetsUsdg: string;
  protocolFeeUsdg?: string;
  nonce?: number;
  signatureDigest?: Hex;
}

export interface DemoVaultState {
  vaultAddress: Address;
  ownerAddress: Address;
  assetAddress: Address;
  strategyAddress: Address;
  publicKeyHex: Hex;
  pkBlobAddress: Address;
  pkBlobCodehash: Hex;
  publicKeyFingerprint: Hex;
  nonce: bigint;
  feeBps: number;
  walletUsdgBalance: bigint; // 6 decimals
  trackedShares: bigint; // 18 decimals
  shareExchangePriceRay: bigint; // 1e18 = 1.000000 USDG per 1e18 shares
  costBasisAssets: bigint;
  lossCarryforwardAssets: bigint;
  cumulativeFeesPaidAssets: bigint;
  activities: DemoActivityRecord[];
}

/**
 * Interactive Demo Mode state machine that executes REAL FIPS 204 ML-DSA-44 verification
 * (`verifyPqSignature`) and exact `calculateYieldFeeBreakdown` share accounting in-browser.
 * Explicitly isolated from real wallet/mainnet balances.
 */
export class DeterministicDemoVaultEngine {
  public static createInitialVault(params: {
    ownerAddress: Address;
    publicKey: Uint8Array;
    seed?: Uint8Array;
    initialWalletUsdg?: bigint;
    feeBps?: number;
  }): DemoVaultState {
    const prepared = prepareMlDsa44PkBlob(params.publicKey, params.seed);
    const vaultHash = keccak256(
      toHex(
        new TextEncoder().encode(
          `qapitum-demo-vault:${params.ownerAddress}:${prepared.codehash}`
        )
      )
    );
    const blobHash = keccak256(
      toHex(new TextEncoder().encode(`qapitum-demo-blob:${prepared.codehash}`))
    );
    const vaultAddress = ("0x" + vaultHash.slice(26)) as Address;
    const pkBlobAddress = ("0x" + blobHash.slice(26)) as Address;

    return {
      vaultAddress,
      ownerAddress: params.ownerAddress,
      assetAddress: ROBINHOOD_MAINNET_EXTERNAL.usdg.address,
      strategyAddress: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
      publicKeyHex: toHex(params.publicKey),
      pkBlobAddress,
      pkBlobCodehash: prepared.codehash,
      publicKeyFingerprint: prepared.publicKeyFingerprint,
      nonce: 1n,
      feeBps: params.feeBps ?? QAPITUM_FEE_POLICY.defaultInitialVaultFeeBps,
      walletUsdgBalance: params.initialWalletUsdg ?? 25_000_000_000n, // 25,000.00 USDG demo faucet
      trackedShares: 0n,
      shareExchangePriceRay: 10n ** 18n,
      costBasisAssets: 0n,
      lossCarryforwardAssets: 0n,
      cumulativeFeesPaidAssets: 0n,
      activities: [
        {
          id: "enroll-0",
          timestamp: new Date().toISOString(),
          type: "vault_enrolled",
          summary: "Personal QapitumVault enrolled with 20,545-byte ML-DSA-44 pkBlob",
          assetsUsdg: "0.00",
          nonce: 0
        }
      ]
    };
  }

  public static grossPositionAssets(state: DemoVaultState): bigint {
    if (state.trackedShares === 0n) return 0n;
    return (state.trackedShares * state.shareExchangePriceRay) / (10n ** 30n);
  }

  public static deposit(state: DemoVaultState, assets: bigint): DemoVaultState {
    if (assets <= 0n || assets > state.walletUsdgBalance) {
      throw new Error("Insufficient Demo USDG wallet balance");
    }
    const sharesMinted = (assets * (10n ** 30n)) / state.shareExchangePriceRay;
    const next: DemoVaultState = {
      ...state,
      walletUsdgBalance: state.walletUsdgBalance - assets,
      trackedShares: state.trackedShares + sharesMinted,
      costBasisAssets: state.costBasisAssets + assets,
      activities: [
        {
          id: `dep-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: "deposited",
          summary: "Supplied USDG into Steakhouse USDG Morpho VaultV2 adapter",
          assetsUsdg: (Number(assets) / 1e6).toFixed(2)
        },
        ...state.activities
      ]
    };
    return next;
  }

  public static simulateYieldBps(state: DemoVaultState, deltaBps: number): DemoVaultState {
    const factor = BigInt(10_000 + deltaBps);
    if (factor <= 0n) throw new Error("Invalid yield delta");
    const nextPrice = (state.shareExchangePriceRay * factor) / 10_000n;
    const beforeAssets = DeterministicDemoVaultEngine.grossPositionAssets(state);
    const updated: DemoVaultState = {
      ...state,
      shareExchangePriceRay: nextPrice
    };
    const afterAssets = DeterministicDemoVaultEngine.grossPositionAssets(updated);
    const diff = Number(afterAssets - beforeAssets) / 1e6;

    return {
      ...updated,
      activities: [
        {
          id: `yld-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: "yield_accrued",
          summary:
            deltaBps >= 0
              ? `Simulated +${(deltaBps / 100).toFixed(2)}% Morpho VaultV2 share appreciation`
              : `Simulated ${(deltaBps / 100).toFixed(2)}% Morpho VaultV2 share drawdown`,
          assetsUsdg: `${diff >= 0 ? "+" : ""}${diff.toFixed(2)}`
        },
        ...state.activities
      ]
    };
  }

  public static executeVerifiedWithdrawal(params: {
    state: DemoVaultState;
    canonicalMessage: Uint8Array;
    pqSignature: Uint8Array;
  }): { nextState: DemoVaultState; breakdown: YieldFeeBreakdown } {
    const { state, canonicalMessage, pqSignature } = params;

    // 1. Verify genuine FIPS 204 ML-DSA-44 signature over the 320-byte canonical message!
    const valid = verifyPqSignature(pqSignature, canonicalMessage, state.publicKeyHex, "ML-DSA-44");
    if (!valid) {
      throw new Error("ML-DSA-44 signature verification failed: withdrawal rejected");
    }

    const decoded = decodeCanonicalAuthorization(canonicalMessage);
    if (decoded.action !== QapitumAuthAction.WITHDRAW_ASSETS) {
      throw new Error("Expected WITHDRAW_ASSETS action tag");
    }
    if (decoded.vault.toLowerCase() !== state.vaultAddress.toLowerCase()) {
      throw new Error("Signature vault address mismatch");
    }
    if (
      decoded.strategyAddress !== "0x0000000000000000000000000000000000000000" &&
      decoded.strategyAddress.toLowerCase() !== state.strategyAddress.toLowerCase()
    ) {
      throw new Error("Signature strategyAddress mismatch");
    }
    if (decoded.protocolFeeBps !== state.feeBps) {
      throw new Error(
        `Signature protocolFeeBps (${decoded.protocolFeeBps}) does not match vault feeBps (${state.feeBps})`
      );
    }
    if (decoded.nonce !== state.nonce) {
      throw new Error(`Invalid authorization nonce: expected ${state.nonce}, got ${decoded.nonce}`);
    }

    const requestedAssets = decoded.primaryAmount;
    const sharesNeeded =
      (requestedAssets * (10n ** 30n) + state.shareExchangePriceRay - 1n) /
      state.shareExchangePriceRay;
    const sharesToBurn =
      sharesNeeded > state.trackedShares && sharesNeeded <= state.trackedShares + 10n ** 13n
        ? state.trackedShares
        : sharesNeeded;

    const grossOut = (sharesToBurn * state.shareExchangePriceRay) / (10n ** 30n);
    const breakdown = calculateYieldFeeBreakdown({
      totalVaultShares: state.trackedShares,
      sharesToBurn,
      grossAssetsOut: grossOut,
      costBasisAssets: state.costBasisAssets,
      lossCarryforwardAssets: state.lossCarryforwardAssets,
      feeBps: state.feeBps,
      feeRecipientConfigured: state.feeBps > 0,
      relayerFeeAssets: decoded.relayerFeeCap
    });

    if (breakdown.netAssetsToRecipient < decoded.minOutput) {
      throw new Error("Slippage exceeded minOutput");
    }

    const sigDigest = keccak256(toHex(pqSignature));
    const nextState: DemoVaultState = {
      ...state,
      nonce: state.nonce + 1n,
      walletUsdgBalance: state.walletUsdgBalance + breakdown.netAssetsToRecipient,
      trackedShares: state.trackedShares - sharesToBurn,
      costBasisAssets: breakdown.nextCostBasisAssets,
      lossCarryforwardAssets: breakdown.nextLossCarryforwardAssets,
      cumulativeFeesPaidAssets: state.cumulativeFeesPaidAssets + breakdown.protocolFeeAssets,
      activities: [
        {
          id: `wd-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: "withdrawn",
          summary: "ML-DSA-44 authorized withdrawal settled",
          assetsUsdg: (Number(breakdown.netAssetsToRecipient) / 1e6).toFixed(2),
          protocolFeeUsdg: (Number(breakdown.protocolFeeAssets) / 1e6).toFixed(2),
          nonce: Number(state.nonce),
          signatureDigest: sigDigest
        },
        ...state.activities
      ]
    };

    return { nextState, breakdown };
  }

  public static rotatePqKey(params: {
    state: DemoVaultState;
    newPublicKey: Uint8Array;
    newSeed?: Uint8Array;
    canonicalMessage: Uint8Array;
    currentKeySignature: Uint8Array;
  }): DemoVaultState {
    const valid = verifyPqSignature(
      params.currentKeySignature,
      params.canonicalMessage,
      params.state.publicKeyHex,
      "ML-DSA-44"
    );
    if (!valid) {
      throw new Error("Current ML-DSA-44 key signature failed verification");
    }
    const decoded = decodeCanonicalAuthorization(params.canonicalMessage);
    if (decoded.action !== QapitumAuthAction.ROTATE_PQ_KEY || decoded.nonce !== params.state.nonce) {
      throw new Error("Invalid key rotation authorization payload");
    }

    const nextPrepared = prepareMlDsa44PkBlob(params.newPublicKey, params.newSeed);
    const nextBlobHash = keccak256(
      toHex(new TextEncoder().encode(`qapitum-demo-blob:${nextPrepared.codehash}`))
    );

    return {
      ...params.state,
      publicKeyHex: toHex(params.newPublicKey),
      pkBlobAddress: ("0x" + nextBlobHash.slice(26)) as Address,
      pkBlobCodehash: nextPrepared.codehash,
      publicKeyFingerprint: nextPrepared.publicKeyFingerprint,
      nonce: params.state.nonce + 1n,
      activities: [
        {
          id: `rot-${Date.now()}`,
          timestamp: new Date().toISOString(),
          type: "pq_key_rotated",
          summary: "Rotated active vault ML-DSA-44 public key blob",
          assetsUsdg: "0.00",
          nonce: Number(params.state.nonce),
          signatureDigest: keccak256(toHex(params.currentKeySignature))
        },
        ...params.state.activities
      ]
    };
  }
}
