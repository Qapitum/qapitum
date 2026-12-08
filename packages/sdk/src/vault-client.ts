import {
  decodeEventLog,
  formatUnits,
  getAddress,
  keccak256,
  type Account,
  type Address,
  type Chain,
  type Hex,
  type PublicClient,
  type Transport,
  type WalletClient
} from "viem";
import { evaluateReleaseGates } from "@qapitum/config";
import {
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signVaultAuthorization,
  type PreparedPkBlob,
  type SignedCanonicalAuthorization
} from "@qapitum/crypto";
import {
  ERC20_READ_WRITE_ABI,
  MORPHO_ADAPTER_ABI,
  MORPHO_VAULT_V2_ABI,
  QAPITUM_VAULT_ABI,
  QAPITUM_VAULT_FACTORY_ABI
} from "./abis.js";

export interface YieldFeeCalculationInput {
  totalVaultShares: bigint;
  sharesToBurn: bigint;
  grossAssetsOut: bigint;
  costBasisAssets: bigint;
  lossCarryforwardAssets: bigint;
  feeBps: number;
  feeRecipientConfigured: boolean;
  relayerFeeAssets?: bigint;
}

export interface YieldFeeBreakdown {
  principalPortion: bigint;
  realizedGain: bigint;
  realizedLoss: bigint;
  lossOffsetApplied: bigint;
  chargeableGain: bigint;
  protocolFeeAssets: bigint;
  relayerFeeAssets: bigint;
  netAssetsToRecipient: bigint;
  nextCostBasisAssets: bigint;
  nextLossCarryforwardAssets: bigint;
}

function mulDivCeil(a: bigint, b: bigint, denom: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return (a * b + denom - 1n) / denom;
}

function mulDivFloor(a: bigint, b: bigint, denom: bigint): bigint {
  if (a === 0n || b === 0n) return 0n;
  return (a * b) / denom;
}

/**
 * Exact BigInt mirror of `QapitumVault._executeRedemptionAndAccounting` in Solidity:
 *   - Proportional share-based cost-basis allocation using Ceil rounding (never under-credits principal)
 *   - High-water loss recovery via `lossCarryforwardAssets`
 *   - Floor rounding on protocol fee (<= 1,000 bps = 10% on positive net realized gain; 0% on principal)
 */
export function calculateYieldFeeBreakdown(input: YieldFeeCalculationInput): YieldFeeBreakdown {
  const {
    totalVaultShares,
    sharesToBurn,
    grossAssetsOut,
    costBasisAssets,
    lossCarryforwardAssets,
    feeBps,
    feeRecipientConfigured,
    relayerFeeAssets = 0n
  } = input;

  if (sharesToBurn <= 0n || sharesToBurn > totalVaultShares) {
    throw new Error("Invalid sharesToBurn relative to totalVaultShares");
  }
  if (feeBps < 0 || feeBps > 1000) {
    throw new Error(`Protocol feeBps (${feeBps}) exceeds 1000 bps ceiling`);
  }

  let principalPortion: bigint;
  if (sharesToBurn === totalVaultShares) {
    principalPortion = costBasisAssets;
  } else {
    const ceilVal = mulDivCeil(costBasisAssets, sharesToBurn, totalVaultShares);
    principalPortion = ceilVal < costBasisAssets ? ceilVal : costBasisAssets;
  }

  const nextCostBasisAssets = costBasisAssets - principalPortion;
  let realizedGain = 0n;
  let realizedLoss = 0n;
  let lossOffsetApplied = 0n;
  let chargeableGain = 0n;
  let protocolFeeAssets = 0n;
  let nextLossCarryforwardAssets = lossCarryforwardAssets;

  if (grossAssetsOut > principalPortion) {
    realizedGain = grossAssetsOut - principalPortion;
    lossOffsetApplied =
      realizedGain < lossCarryforwardAssets ? realizedGain : lossCarryforwardAssets;
    nextLossCarryforwardAssets = lossCarryforwardAssets - lossOffsetApplied;
    chargeableGain = realizedGain - lossOffsetApplied;

    if (feeBps > 0 && feeRecipientConfigured && chargeableGain > 0n) {
      protocolFeeAssets = mulDivFloor(chargeableGain, BigInt(feeBps), 10_000n);
    }
  } else if (principalPortion > grossAssetsOut) {
    realizedLoss = principalPortion - grossAssetsOut;
    nextLossCarryforwardAssets = lossCarryforwardAssets + realizedLoss;
  }

  const totalDeductions = protocolFeeAssets + relayerFeeAssets;
  if (grossAssetsOut < totalDeductions) {
    throw new Error("Deductions exceed gross withdrawal assets");
  }

  return {
    principalPortion,
    realizedGain,
    realizedLoss,
    lossOffsetApplied,
    chargeableGain,
    protocolFeeAssets,
    relayerFeeAssets,
    netAssetsToRecipient: grossAssetsOut - totalDeductions,
    nextCostBasisAssets,
    nextLossCarryforwardAssets
  };
}

export interface OnchainVaultSnapshot {
  vaultAddress: Address;
  owner: Address;
  asset: Address;
  morphoVault: Address;
  verifierAdapter: Address;
  morphoAdapter: Address;
  feeRecipient: Address;
  pkBlob: Address;
  pkBlobCodehash: Hex;
  trDigest: Hex;
  nonce: bigint;
  feeBps: number;
  currentShares: bigint;
  grossPositionAssets: bigint;
  idleVaultAssets: bigint;
  costBasisAssets: bigint;
  unrealizedGainAssets: bigint;
  lossCarryforwardAssets: bigint;
  estimatedFeeOnFullExit: bigint;
  estimatedNetPositionAssets: bigint;
  cumulativeDepositedAssets: bigint;
  cumulativeWithdrawnNetAssets: bigint;
  cumulativeRealizedGainAssets: bigint;
  cumulativeRealizedLossAssets: bigint;
  cumulativeFeesPaidAssets: bigint;
}

export interface OnchainVaultActivityEvent {
  id: string;
  blockNumber: bigint;
  txHash: Hex;
  type: "deposited" | "withdrawn" | "pq_key_rotated";
  summary: string;
  assetsUsdg: string;
  protocolFeeUsdg?: string;
  nonce?: number;
  recipient?: Address;
  submitter?: Address;
}

export interface KeyBindingVerificationResult {
  matchesVault: boolean;
  expectedCodehash: Hex;
  onchainCodehashMatches: boolean;
  reason?: string;
}

const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

export class QapitumVaultClient {
  public static assertWritePermitted(chainId: number): void {
    if (chainId === 4663) {
      const gates = evaluateReleaseGates({ environment: "mainnet" });
      if (!gates.financialWritesPermitted) {
        throw new Error(
          `Robinhood Chain Mainnet (4663) financial writes are locked: ${gates.reasonIfBlocked ?? "Audit pending"}`
        );
      }
    }
  }

  public static async readVaultOnchain(
    publicClient: PublicClient,
    vaultAddress: Address
  ): Promise<OnchainVaultSnapshot> {
    const normalizedVault = getAddress(vaultAddress);
    const code = await publicClient.getBytecode({ address: normalizedVault });
    if (!code || code === "0x") {
      throw new Error(`No contract bytecode found at vault address ${normalizedVault}`);
    }

    const [
      owner,
      asset,
      morphoVault,
      verifierAdapter,
      morphoAdapter,
      feeRecipient,
      pkBlob,
      pkBlobCodehash,
      trDigest,
      nonce,
      feeBps,
      summary,
      lossCarry,
      cumDep,
      cumWd,
      cumGain,
      cumLoss,
      feesPaid
    ] = await Promise.all([
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "OWNER"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "ASSET"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "MORPHO_VAULT"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "VERIFIER_ADAPTER"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "MORPHO_ADAPTER"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "FEE_RECIPIENT"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "pkBlob"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "pkBlobCodehash"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "trDigest"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "nonce"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "FEE_BPS"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "positionSummary"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "lossCarryforwardAssets"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "cumulativeDepositedAssets"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "cumulativeWithdrawnNetAssets"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "cumulativeRealizedGainAssets"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "cumulativeRealizedLossAssets"
      }),
      publicClient.readContract({
        address: normalizedVault,
        abi: QAPITUM_VAULT_ABI,
        functionName: "cumulativeFeesPaidAssets"
      })
    ]);

    const idleVaultAssets = await publicClient.readContract({
      address: asset,
      abi: ERC20_READ_WRITE_ABI,
      functionName: "balanceOf",
      args: [normalizedVault]
    });

    return {
      vaultAddress: normalizedVault,
      owner,
      asset,
      morphoVault,
      verifierAdapter,
      morphoAdapter,
      feeRecipient,
      pkBlob,
      pkBlobCodehash,
      trDigest,
      nonce,
      feeBps: Number(feeBps),
      currentShares: summary[0],
      grossPositionAssets: summary[1],
      idleVaultAssets,
      costBasisAssets: summary[2],
      unrealizedGainAssets: summary[3],
      lossCarryforwardAssets: lossCarry,
      estimatedFeeOnFullExit: summary[4],
      estimatedNetPositionAssets: summary[5],
      cumulativeDepositedAssets: cumDep,
      cumulativeWithdrawnNetAssets: cumWd,
      cumulativeRealizedGainAssets: cumGain,
      cumulativeRealizedLossAssets: cumLoss,
      cumulativeFeesPaidAssets: feesPaid
    };
  }

  public static async discoverVaultsByOwner(
    publicClient: PublicClient,
    factoryAddress: Address,
    ownerAddress: Address
  ): Promise<Address[]> {
    const code = await publicClient.getBytecode({ address: factoryAddress });
    if (!code || code === "0x") return [];
    const list = await publicClient.readContract({
      address: factoryAddress,
      abi: QAPITUM_VAULT_FACTORY_ABI,
      functionName: "getVaultsByOwner",
      args: [ownerAddress]
    });
    return [...list];
  }

  public static async verifyLocalKeyMatchesVault(params: {
    publicKey: Uint8Array;
    seed?: Uint8Array;
    snapshot: Pick<OnchainVaultSnapshot, "pkBlob" | "pkBlobCodehash">;
    publicClient?: PublicClient;
  }): Promise<KeyBindingVerificationResult> {
    let prepared: PreparedPkBlob;
    try {
      prepared = prepareMlDsa44PkBlob(params.publicKey, params.seed);
    } catch (err) {
      return {
        matchesVault: false,
        expectedCodehash: "0x",
        onchainCodehashMatches: false,
        reason: err instanceof Error ? err.message : "Failed to prepare ML-DSA-44 pkBlob"
      };
    }

    if (prepared.codehash.toLowerCase() !== params.snapshot.pkBlobCodehash.toLowerCase()) {
      return {
        matchesVault: false,
        expectedCodehash: prepared.codehash,
        onchainCodehashMatches: false,
        reason: "Local ML-DSA-44 key pkBlobCodehash does not match the vault's bound pkBlobCodehash"
      };
    }

    if (params.publicClient) {
      const runtimeBytes = await params.publicClient.getBytecode({
        address: params.snapshot.pkBlob
      });
      if (!runtimeBytes || runtimeBytes === "0x") {
        return {
          matchesVault: false,
          expectedCodehash: prepared.codehash,
          onchainCodehashMatches: false,
          reason: "Bound pkBlob contract has empty runtime bytecode onchain"
        };
      }
      const runtimeHash = keccak256(runtimeBytes);
      if (runtimeHash.toLowerCase() !== prepared.codehash.toLowerCase()) {
        return {
          matchesVault: false,
          expectedCodehash: prepared.codehash,
          onchainCodehashMatches: false,
          reason: "Onchain pkBlob runtime bytecode hash does not match expected codehash"
        };
      }
    }

    return {
      matchesVault: true,
      expectedCodehash: prepared.codehash,
      onchainCodehashMatches: true
    };
  }

  public static signEnrollment(params: {
    chainId: bigint;
    predictedVault: Address;
    factoryAddress: Address;
    strategyAddress?: Address;
    protocolFeeBps?: number;
    pkBlobCodehash: Hex;
    owner: Address;
    deadline: bigint;
    secretKey: Uint8Array;
  }): SignedCanonicalAuthorization {
    return signVaultAuthorization(
      {
        chainId: params.chainId,
        vault: params.predictedVault,
        action: QapitumAuthAction.ENROLL_VAULT,
        strategyAddress: params.strategyAddress ?? ZERO_ADDRESS,
        protocolFeeBps: params.protocolFeeBps ?? 0,
        targetAddress: params.factoryAddress,
        primaryAmount: BigInt(params.pkBlobCodehash),
        recipient: params.owner,
        minOutput: 0n,
        nonce: 0n,
        deadline: params.deadline,
        relayerFeeCap: 0n,
        designatedRelayer: ZERO_ADDRESS
      },
      params.secretKey
    );
  }

  public static signWithdrawal(params: {
    chainId: bigint;
    vault: Address;
    strategyAddress?: Address;
    protocolFeeBps?: number;
    assetAddress: Address;
    assets: bigint;
    recipient: Address;
    minNetAssetsOut: bigint;
    nonce: bigint;
    deadline: bigint;
    relayerFeeCap?: bigint;
    designatedRelayer?: Address;
    secretKey: Uint8Array;
  }): SignedCanonicalAuthorization {
    return signVaultAuthorization(
      {
        chainId: params.chainId,
        vault: params.vault,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: params.strategyAddress ?? ZERO_ADDRESS,
        protocolFeeBps: params.protocolFeeBps ?? 0,
        targetAddress: params.assetAddress,
        primaryAmount: params.assets,
        recipient: params.recipient,
        minOutput: params.minNetAssetsOut,
        nonce: params.nonce,
        deadline: params.deadline,
        relayerFeeCap: params.relayerFeeCap ?? 0n,
        designatedRelayer: params.designatedRelayer ?? ZERO_ADDRESS
      },
      params.secretKey
    );
  }

  public static signShareRedemption(params: {
    chainId: bigint;
    vault: Address;
    strategyAddress: Address;
    protocolFeeBps: number;
    assetAddress: Address;
    shares: bigint;
    recipient: Address;
    minNetAssetsOut: bigint;
    nonce: bigint;
    deadline: bigint;
    relayerFeeCap?: bigint;
    designatedRelayer?: Address;
    secretKey: Uint8Array;
  }): SignedCanonicalAuthorization {
    return signVaultAuthorization(
      {
        chainId: params.chainId,
        vault: params.vault,
        action: QapitumAuthAction.REDEEM_SHARES,
        strategyAddress: params.strategyAddress,
        protocolFeeBps: params.protocolFeeBps,
        targetAddress: params.assetAddress,
        primaryAmount: params.shares,
        recipient: params.recipient,
        minOutput: params.minNetAssetsOut,
        nonce: params.nonce,
        deadline: params.deadline,
        relayerFeeCap: params.relayerFeeCap ?? 0n,
        designatedRelayer: params.designatedRelayer ?? ZERO_ADDRESS
      },
      params.secretKey
    );
  }

  public static signKeyRotation(params: {
    chainId: bigint;
    vault: Address;
    strategyAddress: Address;
    protocolFeeBps: number;
    newPkBlob: Address;
    newPkBlobCodehash: Hex;
    owner: Address;
    nonce: bigint;
    deadline: bigint;
    relayerFeeCap?: bigint;
    designatedRelayer?: Address;
    currentSecretKey: Uint8Array;
  }): SignedCanonicalAuthorization {
    return signVaultAuthorization(
      {
        chainId: params.chainId,
        vault: params.vault,
        action: QapitumAuthAction.ROTATE_PQ_KEY,
        strategyAddress: params.strategyAddress,
        protocolFeeBps: params.protocolFeeBps,
        targetAddress: params.newPkBlob,
        primaryAmount: BigInt(params.newPkBlobCodehash),
        recipient: params.owner,
        minOutput: 0n,
        nonce: params.nonce,
        deadline: params.deadline,
        relayerFeeCap: params.relayerFeeCap ?? 0n,
        designatedRelayer: params.designatedRelayer ?? ZERO_ADDRESS
      },
      params.currentSecretKey
    );
  }

  public static async readFactoryConfig(
    publicClient: PublicClient,
    factoryAddress: Address
  ): Promise<{
    verifierAdapter: Address;
    morphoAdapter: Address;
    asset: Address;
    morphoVault: Address;
    defaultFeeRecipient: Address;
    defaultFeeBps: number;
  }> {
    const [verifierAdapter, morphoAdapter, asset, defaultFeeRecipient, defaultFeeBps] =
      await Promise.all([
        publicClient.readContract({
          address: factoryAddress,
          abi: QAPITUM_VAULT_FACTORY_ABI,
          functionName: "VERIFIER_ADAPTER"
        }),
        publicClient.readContract({
          address: factoryAddress,
          abi: QAPITUM_VAULT_FACTORY_ABI,
          functionName: "MORPHO_ADAPTER"
        }),
        publicClient.readContract({
          address: factoryAddress,
          abi: QAPITUM_VAULT_FACTORY_ABI,
          functionName: "ASSET"
        }),
        publicClient.readContract({
          address: factoryAddress,
          abi: QAPITUM_VAULT_FACTORY_ABI,
          functionName: "DEFAULT_FEE_RECIPIENT"
        }),
        publicClient.readContract({
          address: factoryAddress,
          abi: QAPITUM_VAULT_FACTORY_ABI,
          functionName: "DEFAULT_FEE_BPS"
        })
      ]);

    const morphoVault = await publicClient.readContract({
      address: morphoAdapter,
      abi: MORPHO_ADAPTER_ABI,
      functionName: "MORPHO_VAULT"
    });

    return {
      verifierAdapter,
      morphoAdapter,
      asset,
      morphoVault,
      defaultFeeRecipient,
      defaultFeeBps: Number(defaultFeeBps)
    };
  }

  public static async deployPkBlob(params: {
    publicClient: PublicClient;
    walletClient: WalletClient<Transport, Chain, Account>;
    factoryAddress: Address;
    preparedBlob: PreparedPkBlob;
  }): Promise<{ pkBlobAddress: Address; codehash: Hex; txHash: Hex; gasUsed: bigint }> {
    const chainId = await params.publicClient.getChainId();
    QapitumVaultClient.assertWritePermitted(chainId);

    const txHash = await params.walletClient.writeContract({
      address: params.factoryAddress,
      abi: QAPITUM_VAULT_FACTORY_ABI,
      functionName: "deployPkBlob",
      args: [params.preparedBlob.blobHex]
    });

    const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`pkBlob deployment transaction reverted (${txHash})`);
    }

    let pkBlobAddress: Address | null = null;
    for (const log of receipt.logs) {
      try {
        const decoded = decodeEventLog({
          abi: QAPITUM_VAULT_FACTORY_ABI,
          data: log.data,
          topics: log.topics
        });
        if (decoded.eventName === "PkBlobDeployed") {
          pkBlobAddress = decoded.args.pkBlob;
          break;
        }
      } catch {
        // non-matching log
      }
    }

    if (!pkBlobAddress) {
      throw new Error("PkBlobDeployed event missing from receipt");
    }

    const runtimeCode = await params.publicClient.getBytecode({ address: pkBlobAddress });
    if (!runtimeCode || keccak256(runtimeCode) !== params.preparedBlob.codehash) {
      throw new Error("Deployed pkBlob bytecode hash mismatch");
    }

    return {
      pkBlobAddress,
      codehash: params.preparedBlob.codehash,
      txHash,
      gasUsed: receipt.gasUsed
    };
  }

  public static async createVault(params: {
    publicClient: PublicClient;
    walletClient: WalletClient<Transport, Chain, Account>;
    factoryAddress: Address;
    owner: Address;
    pkBlobAddress: Address;
    pkBlobCodehash: Hex;
    userSalt: Hex;
    secretKey: Uint8Array;
    deadlineSecondsFromNow?: number;
  }): Promise<{
    vaultAddress: Address;
    predictedVault: Address;
    txHash: Hex;
    gasUsed: bigint;
    enrollmentSignatureHex: Hex;
  }> {
    const chainId = await params.publicClient.getChainId();
    QapitumVaultClient.assertWritePermitted(chainId);

    const factoryConfig = await QapitumVaultClient.readFactoryConfig(
      params.publicClient,
      params.factoryAddress
    );

    const [predictedVault] = await params.publicClient.readContract({
      address: params.factoryAddress,
      abi: QAPITUM_VAULT_FACTORY_ABI,
      functionName: "predictVaultAddress",
      args: [params.owner, params.pkBlobAddress, params.pkBlobCodehash, params.userSalt]
    });

    const latestBlock = await params.publicClient.getBlock();
    const deadline = latestBlock.timestamp + BigInt(params.deadlineSecondsFromNow ?? 3600);

    const enrollmentSigned = QapitumVaultClient.signEnrollment({
      chainId: BigInt(chainId),
      predictedVault,
      factoryAddress: params.factoryAddress,
      strategyAddress: factoryConfig.morphoVault,
      protocolFeeBps: factoryConfig.defaultFeeBps,
      pkBlobCodehash: params.pkBlobCodehash,
      owner: params.owner,
      deadline,
      secretKey: params.secretKey
    });

    const txHash = await params.walletClient.writeContract({
      address: params.factoryAddress,
      abi: QAPITUM_VAULT_FACTORY_ABI,
      functionName: "createVault",
      args: [
        params.owner,
        params.pkBlobAddress,
        params.pkBlobCodehash,
        params.userSalt,
        deadline,
        enrollmentSigned.signatureHex
      ]
    });

    const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`Vault deployment reverted (${txHash})`);
    }

    const snapshot = await QapitumVaultClient.readVaultOnchain(
      params.publicClient,
      predictedVault
    );
    if (
      snapshot.pkBlob.toLowerCase() !== params.pkBlobAddress.toLowerCase() ||
      snapshot.pkBlobCodehash.toLowerCase() !== params.pkBlobCodehash.toLowerCase()
    ) {
      throw new Error("Post-deployment verification failed: vault pkBlob mismatch");
    }

    return {
      vaultAddress: predictedVault,
      predictedVault,
      txHash,
      gasUsed: receipt.gasUsed,
      enrollmentSignatureHex: enrollmentSigned.signatureHex
    };
  }

  public static async depositAssets(params: {
    publicClient: PublicClient;
    walletClient: WalletClient<Transport, Chain, Account>;
    vaultAddress: Address;
    assets: bigint;
    slippageBps?: number;
  }): Promise<{
    approveTxHash: Hex | null;
    depositTxHash: Hex;
    sharesMinted: bigint;
    totalGasUsed: bigint;
  }> {
    if (params.assets <= 0n) {
      throw new Error("Deposit amount must be greater than zero");
    }
    const chainId = await params.publicClient.getChainId();
    QapitumVaultClient.assertWritePermitted(chainId);

    const snapshot = await QapitumVaultClient.readVaultOnchain(
      params.publicClient,
      params.vaultAddress
    );

    const previewShares = await params.publicClient.readContract({
      address: snapshot.morphoVault,
      abi: MORPHO_VAULT_V2_ABI,
      functionName: "previewDeposit",
      args: [params.assets]
    });
    const slippage = BigInt(params.slippageBps ?? 50); // default 0.50% max share slippage
    const minSharesOut =
      previewShares > 0n ? (previewShares * (10_000n - slippage)) / 10_000n : 1n;

    const currentAllowance = await params.publicClient.readContract({
      address: snapshot.asset,
      abi: ERC20_READ_WRITE_ABI,
      functionName: "allowance",
      args: [params.walletClient.account.address, params.vaultAddress]
    });

    let approveTxHash: Hex | null = null;
    let totalGasUsed = 0n;

    // Exact token approval for this deposit (never unlimited maxUint256)
    if (currentAllowance !== params.assets) {
      approveTxHash = await params.walletClient.writeContract({
        address: snapshot.asset,
        abi: ERC20_READ_WRITE_ABI,
        functionName: "approve",
        args: [params.vaultAddress, params.assets]
      });
      const approveReceipt = await params.publicClient.waitForTransactionReceipt({
        hash: approveTxHash
      });
      if (approveReceipt.status !== "success") {
        throw new Error(`ERC-20 exact approval reverted (${approveTxHash})`);
      }
      totalGasUsed += approveReceipt.gasUsed;
    }

    const sharesBefore = await params.publicClient.readContract({
      address: snapshot.morphoVault,
      abi: MORPHO_VAULT_V2_ABI,
      functionName: "balanceOf",
      args: [params.vaultAddress]
    });

    const depositTxHash = await params.walletClient.writeContract({
      address: params.vaultAddress,
      abi: QAPITUM_VAULT_ABI,
      functionName: "deposit",
      args: [params.assets, minSharesOut > 0n ? minSharesOut : 1n]
    });
    const depositReceipt = await params.publicClient.waitForTransactionReceipt({
      hash: depositTxHash
    });
    if (depositReceipt.status !== "success") {
      throw new Error(`Vault deposit reverted (${depositTxHash})`);
    }
    totalGasUsed += depositReceipt.gasUsed;

    const sharesAfter = await params.publicClient.readContract({
      address: snapshot.morphoVault,
      abi: MORPHO_VAULT_V2_ABI,
      functionName: "balanceOf",
      args: [params.vaultAddress]
    });

    if (sharesAfter <= sharesBefore) {
      throw new Error("External strategy shares were not minted to QapitumVault");
    }

    return {
      approveTxHash,
      depositTxHash,
      sharesMinted: sharesAfter - sharesBefore,
      totalGasUsed
    };
  }

  public static async executeSignedWithdrawal(params: {
    publicClient: PublicClient;
    walletClient: WalletClient<Transport, Chain, Account>;
    vaultAddress: Address;
    assets: bigint;
    recipient: Address;
    minNetAssetsOut: bigint;
    secretKey: Uint8Array;
    deadlineSecondsFromNow?: number;
    relayerFeeCap?: bigint;
    relayerFee?: bigint;
    designatedRelayer?: Address;
  }): Promise<{
    txHash: Hex;
    gasUsed: bigint;
    signed: SignedCanonicalAuthorization;
    netAssetsOut: bigint;
    protocolFeePaid: bigint;
  }> {
    const chainId = await params.publicClient.getChainId();
    QapitumVaultClient.assertWritePermitted(chainId);

    const snapshot = await QapitumVaultClient.readVaultOnchain(
      params.publicClient,
      params.vaultAddress
    );
    const latestBlock = await params.publicClient.getBlock();
    const deadline = latestBlock.timestamp + BigInt(params.deadlineSecondsFromNow ?? 3600);
    const relayerFeeCap = params.relayerFeeCap ?? 0n;
    const relayerFee = params.relayerFee ?? 0n;
    const designatedRelayer = params.designatedRelayer ?? ZERO_ADDRESS;

    const signed = QapitumVaultClient.signWithdrawal({
      chainId: BigInt(chainId),
      vault: snapshot.vaultAddress,
      strategyAddress: snapshot.morphoVault,
      protocolFeeBps: snapshot.feeBps,
      assetAddress: snapshot.asset,
      assets: params.assets,
      recipient: params.recipient,
      minNetAssetsOut: params.minNetAssetsOut,
      nonce: snapshot.nonce,
      deadline,
      relayerFeeCap,
      designatedRelayer,
      secretKey: params.secretKey
    });

    const txHash = await params.walletClient.writeContract({
      address: snapshot.vaultAddress,
      abi: QAPITUM_VAULT_ABI,
      functionName: "withdrawAssets",
      args: [
        {
          amountOrShares: params.assets,
          recipient: params.recipient,
          minNetAssetsOut: params.minNetAssetsOut,
          deadline,
          relayerFeeCap,
          relayerFee,
          designatedRelayer
        },
        signed.signatureHex
      ]
    });

    const receipt = await params.publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error(`PQ withdrawal reverted (${txHash})`);
    }

    let netAssetsOut = 0n;
    let protocolFeePaid = 0n;
    for (const log of receipt.logs) {
      try {
        const decoded = decodeEventLog({
          abi: QAPITUM_VAULT_ABI,
          data: log.data,
          topics: log.topics
        });
        if (decoded.eventName === "Withdrawn") {
          netAssetsOut = decoded.args.netAssetsToRecipient;
          protocolFeePaid = decoded.args.protocolFee;
          break;
        }
      } catch {
        // non-matching log
      }
    }

    return {
      txHash,
      gasUsed: receipt.gasUsed,
      signed,
      netAssetsOut,
      protocolFeePaid
    };
  }

  public static async fetchVaultEventHistory(
    publicClient: PublicClient,
    vaultAddress: Address,
    fromBlock: bigint = 0n
  ): Promise<OnchainVaultActivityEvent[]> {
    const logs = await publicClient.getLogs({
      address: vaultAddress,
      fromBlock
    });

    const events: OnchainVaultActivityEvent[] = [];

    for (const log of logs) {
      if (!log.transactionHash || log.blockNumber === null) continue;
      try {
        const decoded = decodeEventLog({
          abi: QAPITUM_VAULT_ABI,
          data: log.data,
          topics: log.topics
        });
        if (decoded.eventName === "Deposited") {
          events.push({
            id: `${log.transactionHash}-${log.logIndex ?? 0}`,
            blockNumber: log.blockNumber,
            txHash: log.transactionHash,
            type: "deposited",
            summary: `Supplied USDG into personal vault from ${decoded.args.caller.slice(0, 6)}...${decoded.args.caller.slice(-4)}`,
            assetsUsdg: Number(formatUnits(decoded.args.assetsSupplied, 6)).toFixed(2),
            submitter: decoded.args.caller
          });
        } else if (decoded.eventName === "Withdrawn") {
          events.push({
            id: `${log.transactionHash}-${log.logIndex ?? 0}`,
            blockNumber: log.blockNumber,
            txHash: log.transactionHash,
            type: "withdrawn",
            summary: `ML-DSA-44 authorized withdrawal to ${decoded.args.recipient.slice(0, 6)}...${decoded.args.recipient.slice(-4)}`,
            assetsUsdg: Number(formatUnits(decoded.args.netAssetsToRecipient, 6)).toFixed(2),
            protocolFeeUsdg: Number(formatUnits(decoded.args.protocolFee, 6)).toFixed(2),
            nonce: Number(decoded.args.usedNonce),
            recipient: decoded.args.recipient,
            submitter: decoded.args.submitter
          });
        } else if (decoded.eventName === "PqKeyRotated") {
          events.push({
            id: `${log.transactionHash}-${log.logIndex ?? 0}`,
            blockNumber: log.blockNumber,
            txHash: log.transactionHash,
            type: "pq_key_rotated",
            summary: `Rotated bound pkBlob to ${decoded.args.newPkBlob.slice(0, 8)}...`,
            assetsUsdg: "0.00",
            nonce: Number(decoded.args.usedNonce)
          });
        }
      } catch {
        // ignore unrelated logs
      }
    }

    return events.sort((a, b) => Number(b.blockNumber - a.blockNumber));
  }
}
