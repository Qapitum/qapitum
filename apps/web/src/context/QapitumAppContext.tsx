"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  http,
  keccak256,
  parseUnits,
  stringToHex,
  zeroAddress,
  type Address,
  type Hex
} from "viem";
import { useAccount, useConnect, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import {
  localAnvilChain,
  QAPITUM_FEE_POLICY,
  robinhoodMainnetChain,
  robinhoodTestnetChain
} from "@qapitum/config";
import {
  createEncryptedBackup,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  restoreEncryptedBackup,
  signVaultAuthorization,
  zeroizeBytes,
  type Argon2Profile,
  type EncryptedRecoveryBackupV1,
  type QapitumPqKeyPair
} from "@qapitum/crypto";
import {
  calculateYieldFeeBreakdown,
  DeterministicDemoVaultEngine,
  ERC20_READ_WRITE_ABI,
  fetchLiveRobinhoodMorphoTelemetry,
  MORPHO_VAULT_V2_ABI,
  QAPITUM_VAULT_ABI,
  QAPITUM_VAULT_FACTORY_ABI,
  QapitumVaultClient,
  TESTNET_USDG_ABI,
  type DemoVaultState,
  type LiveMorphoMarketTelemetry,
  type OnchainVaultActivityEvent,
  type OnchainVaultSnapshot,
  type YieldFeeBreakdown
} from "@qapitum/sdk";
import {
  buildExplorerTxUrl,
  clearDeploymentOverride,
  getChainDeploymentConfig,
  saveDeploymentOverride,
  type ChainDeploymentConfig,
  type RuntimeDeploymentOverride
} from "@/lib/deployments";
import { getAddEthereumChainParameter } from "@/lib/wagmi";

export type AppEnvironmentMode = "demo" | "onchain" | "testnet" | "mainnet-read-only";

export interface StoredEncryptedKeyRecord {
  fingerprint: Hex;
  pkBlobCodehash: Hex;
  envelope: EncryptedRecoveryBackupV1;
  createdAt: string;
  restoreVerifiedAt: string | null;
  associatedVaults: Address[];
}

export type TransactionLifecycleStatus =
  | "idle"
  | "awaiting_wallet"
  | "submitted"
  | "confirmed"
  | "reverted"
  | "error";

export interface TransactionLifecycleState {
  status: TransactionLifecycleStatus;
  label: string | null;
  txHash: Hex | null;
  explorerUrl: string | null;
  gasUsed: bigint | null;
  errorMessage: string | null;
}

export interface VaultSecurityStatuses {
  walletConnected: boolean;
  networkSupportedForWrites: boolean;
  contractsConfigured: boolean;
  vaultDeployed: boolean;
  pqConfiguredOnchain: boolean;
  localSigningKeyUnlocked: boolean;
  localKeyMatchesVault: boolean;
  lockedBackupAvailableForVault: boolean;
  recoveryVerified: boolean;
  readOnlyNoLocalKey: boolean;
}

interface QapitumContextValue {
  mode: AppEnvironmentMode;
  setMode: (m: AppEnvironmentMode) => void;
  // Wallet connectivity
  isWalletConnected: boolean;
  walletAddress: Address | null;
  walletChainId: number | null;
  connectorName: string | null;
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean) => void;
  disconnectWallet: () => void;
  switchOrAddNetwork: (targetChainId: 31337 | 46630 | 4663) => Promise<void>;
  // Deployment & Runtime config
  activeChainId: 31337 | 46630 | 4663;
  deploymentConfig: ChainDeploymentConfig;
  updateRuntimeDeployment: (override: RuntimeDeploymentOverride) => void;
  resetRuntimeDeployment: (chainId: 31337 | 46630) => void;
  // Vault & Balances (Onchain)
  discoveredVaults: Address[];
  selectedVaultAddress: Address | null;
  selectVaultAddress: (vault: Address | null) => void;
  inspectManualVaultAddress: (vaultInput: string) => Promise<void>;
  onchainVault: OnchainVaultSnapshot | null;
  onchainActivities: OnchainVaultActivityEvent[];
  walletOnchainUsdgBalance: bigint;
  walletNativeEthBalance: bigint;
  onchainLoading: boolean;
  refreshOnchainState: () => Promise<void>;
  // Transaction lifecycle
  txState: TransactionLifecycleState;
  clearTxState: () => void;
  deployOnchainVault: () => Promise<Address>;
  mintTestnetUsdgOnchain: (amountUsdg: number) => Promise<Hex>;
  depositOnchainUsdg: (amountUsdg: number) => Promise<Hex>;
  signAndWithdrawOnchainUsdg: (params: {
    amountUsdg: number;
    recipient: Address;
    slippageBps?: number;
  }) => Promise<{ txHash: Hex; netReceivedEstimate: bigint }>;
  // Post-Quantum Key & Encrypted-Only Backup Management
  connectedOwnerAddress: Address;
  pqKeyPair: QapitumPqKeyPair | null;
  activeKeyCodehash: Hex | null;
  backupEnvelope: EncryptedRecoveryBackupV1 | null;
  storedBackups: StoredEncryptedKeyRecord[];
  statuses: VaultSecurityStatuses;
  generateFreshVaultIdentity: () => void;
  lockActivePqKey: () => void;
  exportEncryptedKeyBackup: (
    passphrase: string,
    profile?: Argon2Profile
  ) => Promise<EncryptedRecoveryBackupV1>;
  verifyBackupRestoreCheck: (
    passphrase: string,
    envelopeOverride?: EncryptedRecoveryBackupV1
  ) => Promise<void>;
  unlockStoredBackup: (pkBlobCodehashOrFingerprint: Hex, passphrase: string) => Promise<void>;
  importEncryptedKeyBackup: (
    envelope: EncryptedRecoveryBackupV1,
    passphrase: string
  ) => Promise<void>;
  // Demo Mode & Live Telemetry
  demoVault: DemoVaultState | null;
  liveTelemetry: LiveMorphoMarketTelemetry | null;
  telemetryLoading: boolean;
  refreshTelemetry: () => Promise<void>;
  depositDemoUsdg: (amountUsdg: number) => void;
  simulateDemoYield: (bps: number) => void;
  signAndWithdrawDemoUsdg: (params: {
    amountUsdg: number;
    recipient: Address;
    tamperSignatureBit?: boolean;
  }) => { breakdown: YieldFeeBreakdown; signatureHex: string; messageHex: string };
  rotateDemoPqKey: () => { newFingerprint: string; signatureHex: string };
}

const QapitumAppContext = createContext<QapitumContextValue | null>(null);

const DEFAULT_DEMO_OWNER: Address = "0x71C95911E9a5D330f4D621842EC243EE1343292e";
const ENCRYPTED_BACKUPS_STORAGE_KEY = "qapitum.encrypted_backups.v1";

function loadStoredEncryptedBackups(): StoredEncryptedKeyRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ENCRYPTED_BACKUPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as StoredEncryptedKeyRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistStoredEncryptedBackups(records: StoredEncryptedKeyRecord[]): void {
  if (typeof window === "undefined") return;
  // Security invariant: verify no plaintext secretKey or seed property exists before writing
  const sanitized = records.map((r) => ({
    fingerprint: r.fingerprint,
    pkBlobCodehash: r.pkBlobCodehash,
    envelope: r.envelope,
    createdAt: r.createdAt,
    restoreVerifiedAt: r.restoreVerifiedAt,
    associatedVaults: r.associatedVaults
  }));
  window.localStorage.setItem(ENCRYPTED_BACKUPS_STORAGE_KEY, JSON.stringify(sanitized));
}

function resolveChainObj(chainId: 31337 | 46630 | 4663, rpcUrl: string) {
  if (chainId === 31337) {
    return {
      ...localAnvilChain,
      rpcUrls: { default: { http: [rpcUrl] } }
    };
  }
  if (chainId === 46630) {
    return {
      ...robinhoodTestnetChain,
      rpcUrls: { default: { http: [rpcUrl] } }
    };
  }
  return {
    ...robinhoodMainnetChain,
    rpcUrls: { default: { http: [rpcUrl] } }
  };
}

function resolveDefaultKdfProfile(): Argon2Profile {
  if (
    typeof window !== "undefined" &&
    (window as unknown as { __QAPITUM_FAST_KDF__?: boolean }).__QAPITUM_FAST_KDF__ === true
  ) {
    return "test";
  }
  return "interactive";
}

export function QapitumAppProvider({ children }: { children: React.ReactNode }) {
  const { address: wagmiAddress, isConnected, chainId: wagmiChainId, connector } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();
  useConnectors();
  useConnect();

  const [mode, setModeState] = useState<AppEnvironmentMode>("demo");
  const [connectModalOpen, setConnectModalOpen] = useState<boolean>(false);
  const [deploymentTick, setDeploymentTick] = useState<number>(0);

  // In-memory ONLY active PQ keypair (never persisted in plaintext)
  const [pqKeyPair, setPqKeyPair] = useState<QapitumPqKeyPair | null>(null);
  const [storedBackups, setStoredBackups] = useState<StoredEncryptedKeyRecord[]>([]);
  const [demoVault, setDemoVault] = useState<DemoVaultState | null>(null);

  // Onchain state
  const [discoveredVaults, setDiscoveredVaults] = useState<Address[]>([]);
  const [selectedVaultAddress, setSelectedVaultAddress] = useState<Address | null>(null);
  const [onchainVault, setOnchainVault] = useState<OnchainVaultSnapshot | null>(null);
  const [onchainActivities, setOnchainActivities] = useState<OnchainVaultActivityEvent[]>([]);
  const [walletOnchainUsdgBalance, setWalletOnchainUsdgBalance] = useState<bigint>(0n);
  const [walletNativeEthBalance, setWalletNativeEthBalance] = useState<bigint>(0n);
  const [resolvedFactoryAsset, setResolvedFactoryAsset] = useState<Address | null>(null);
  const [resolvedFactoryMorpho, setResolvedFactoryMorpho] = useState<Address | null>(null);
  const [onchainLoading, setOnchainLoading] = useState<boolean>(false);
  const [localKeyOnchainValid, setLocalKeyOnchainValid] = useState<boolean>(false);

  const [txState, setTxState] = useState<TransactionLifecycleState>({
    status: "idle",
    label: null,
    txHash: null,
    explorerUrl: null,
    gasUsed: null,
    errorMessage: null
  });

  // Live telemetry
  const [liveTelemetry, setLiveTelemetry] = useState<LiveMorphoMarketTelemetry | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);

  useEffect(() => {
    setStoredBackups(loadStoredEncryptedBackups());
  }, []);

  // Automatically switch into onchain mode when user connects a real wallet on 31337 or 46630
  useEffect(() => {
    if (isConnected && wagmiAddress) {
      if (wagmiChainId === 4663) {
        setModeState("mainnet-read-only");
      } else {
        setModeState((prev) => (prev === "demo" ? "onchain" : prev));
      }
    }
  }, [isConnected, wagmiAddress, wagmiChainId]);

  const setMode = useCallback((next: AppEnvironmentMode) => {
    setModeState(next === "testnet" ? "onchain" : next);
  }, []);

  const activeChainId: 31337 | 46630 | 4663 = useMemo(() => {
    if (mode === "mainnet-read-only" || wagmiChainId === 4663) return 4663;
    if (wagmiChainId === 31337) return 31337;
    if (wagmiChainId === 46630) return 46630;
    const localCfg = getChainDeploymentConfig(31337);
    if (localCfg.factoryAddress) return 31337;
    return 46630;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, wagmiChainId, deploymentTick]);

  const deploymentConfig = useMemo(() => {
    const base = getChainDeploymentConfig(activeChainId);
    return {
      ...base,
      assetAddress: resolvedFactoryAsset ?? base.assetAddress,
      morphoVaultAddress: resolvedFactoryMorpho ?? base.morphoVaultAddress
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChainId, deploymentTick, resolvedFactoryAsset, resolvedFactoryMorpho]);

  const publicClient = useMemo(() => {
    const chain = resolveChainObj(activeChainId, deploymentConfig.rpcUrl);
    return createPublicClient({
      chain,
      transport: http(deploymentConfig.rpcUrl)
    });
  }, [activeChainId, deploymentConfig.rpcUrl]);

  const activeKeyCodehash = useMemo<Hex | null>(() => {
    if (!pqKeyPair) return null;
    try {
      return prepareMlDsa44PkBlob(pqKeyPair.publicKey, pqKeyPair.seed).codehash;
    } catch {
      return null;
    }
  }, [pqKeyPair]);

  const activeBackupRecord = useMemo(() => {
    if (activeKeyCodehash) {
      return storedBackups.find((r) => r.pkBlobCodehash === activeKeyCodehash) ?? null;
    }
    if (onchainVault) {
      return storedBackups.find((r) => r.pkBlobCodehash === onchainVault.pkBlobCodehash) ?? null;
    }
    return null;
  }, [activeKeyCodehash, onchainVault, storedBackups]);

  const backupEnvelope = activeBackupRecord?.envelope ?? null;

  const refreshTelemetry = useCallback(async () => {
    setTelemetryLoading(true);
    try {
      const data = await fetchLiveRobinhoodMorphoTelemetry();
      setLiveTelemetry(data);
    } catch {
      // Leave liveTelemetry null if offline; UI states RPC unreachable truthfully
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTelemetry();
  }, [refreshTelemetry]);

  const refreshOnchainState = useCallback(async () => {
    if (mode === "demo") return;
    setOnchainLoading(true);
    try {
      const baseCfg = getChainDeploymentConfig(activeChainId);
      let assetAddr = baseCfg.assetAddress;
      let morphoAddr = baseCfg.morphoVaultAddress;

      if (baseCfg.factoryAddress) {
        try {
          const fCfg = await QapitumVaultClient.readFactoryConfig(
            publicClient,
            baseCfg.factoryAddress
          );
          assetAddr = fCfg.asset;
          morphoAddr = fCfg.morphoVault;
          setResolvedFactoryAsset(fCfg.asset);
          setResolvedFactoryMorpho(fCfg.morphoVault);
        } catch {
          // Factory may not be deployed on this RPC yet
        }
      }

      if (wagmiAddress) {
        try {
          const ethBal = await publicClient.getBalance({ address: wagmiAddress });
          setWalletNativeEthBalance(ethBal);
        } catch {
          setWalletNativeEthBalance(0n);
        }

        if (assetAddr) {
          try {
            const usdgBal = await publicClient.readContract({
              address: assetAddr,
              abi: ERC20_READ_WRITE_ABI,
              functionName: "balanceOf",
              args: [wagmiAddress]
            });
            setWalletOnchainUsdgBalance(usdgBal);
          } catch {
            setWalletOnchainUsdgBalance(0n);
          }
        }
      } else {
        setWalletNativeEthBalance(0n);
        setWalletOnchainUsdgBalance(0n);
      }

      let targetVault = selectedVaultAddress;
      if (wagmiAddress && baseCfg.factoryAddress) {
        try {
          const vaults = await QapitumVaultClient.discoverVaultsByOwner(
            publicClient,
            baseCfg.factoryAddress,
            wagmiAddress
          );
          setDiscoveredVaults(vaults);
          if (!targetVault && vaults.length > 0) {
            targetVault = vaults[vaults.length - 1]!;
            setSelectedVaultAddress(targetVault);
          }
        } catch {
          setDiscoveredVaults([]);
        }
      } else if (!wagmiAddress) {
        setDiscoveredVaults([]);
      }

      if (targetVault) {
        try {
          const snap = await QapitumVaultClient.readVaultOnchain(publicClient, targetVault);
          setOnchainVault(snap);
          const events = await QapitumVaultClient.fetchVaultEventHistory(publicClient, targetVault);
          setOnchainActivities(events);

          if (pqKeyPair) {
            const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
              publicKey: pqKeyPair.publicKey,
              seed: pqKeyPair.seed,
              snapshot: snap,
              publicClient
            });
            setLocalKeyOnchainValid(check.matchesVault);
          } else {
            setLocalKeyOnchainValid(false);
          }
        } catch {
          setOnchainVault(null);
          setOnchainActivities([]);
          setLocalKeyOnchainValid(false);
        }
      } else {
        setOnchainVault(null);
        setOnchainActivities([]);
        setLocalKeyOnchainValid(false);
      }
    } finally {
      setOnchainLoading(false);
    }
  }, [activeChainId, mode, pqKeyPair, publicClient, selectedVaultAddress, wagmiAddress]);

  useEffect(() => {
    void refreshOnchainState();
  }, [refreshOnchainState]);

  const getConnectedWalletClient = useCallback(async () => {
    if (!isConnected || !wagmiAddress || !connector) {
      throw new Error("Connect an EVM wallet first.");
    }
    if (wagmiChainId !== activeChainId) {
      throw new Error(
        `Switch your wallet network to ${deploymentConfig.chainName} (Chain ID ${activeChainId}) before submitting a transaction.`
      );
    }
    const provider = (await connector.getProvider()) as {
      request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
    };
    const chain = resolveChainObj(activeChainId, deploymentConfig.rpcUrl);
    return createWalletClient({
      account: wagmiAddress,
      chain,
      transport: custom(provider)
    });
  }, [
    activeChainId,
    connector,
    deploymentConfig.chainName,
    deploymentConfig.rpcUrl,
    isConnected,
    wagmiAddress,
    wagmiChainId
  ]);

  const switchOrAddNetwork = useCallback(
    async (targetChainId: 31337 | 46630 | 4663) => {
      try {
        await switchChainAsync({ chainId: targetChainId });
      } catch (err: unknown) {
        const code = (err as { code?: number })?.code;
        if ((code === 4902 || String(err).includes("4902")) && connector) {
          const provider = (await connector.getProvider()) as {
            request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
          };
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [getAddEthereumChainParameter(targetChainId)]
          });
          await switchChainAsync({ chainId: targetChainId });
          return;
        }
        throw err;
      }
    },
    [connector, switchChainAsync]
  );

  const disconnectWallet = useCallback(() => {
    disconnect();
    setSelectedVaultAddress(null);
    setOnchainVault(null);
    setDiscoveredVaults([]);
  }, [disconnect]);

  const updateRuntimeDeployment = useCallback((override: RuntimeDeploymentOverride) => {
    saveDeploymentOverride(override);
    setResolvedFactoryAsset(null);
    setResolvedFactoryMorpho(null);
    setDeploymentTick((t) => t + 1);
  }, []);

  const resetRuntimeDeployment = useCallback((chainId: 31337 | 46630) => {
    clearDeploymentOverride(chainId);
    setResolvedFactoryAsset(null);
    setResolvedFactoryMorpho(null);
    setDeploymentTick((t) => t + 1);
  }, []);

  const inspectManualVaultAddress = useCallback(
    async (vaultInput: string) => {
      const trimmed = vaultInput.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(trimmed)) {
        throw new Error("Enter a valid 20-byte EVM vault address (0x...).");
      }
      const addr = trimmed as Address;
      const snap = await QapitumVaultClient.readVaultOnchain(publicClient, addr);
      setSelectedVaultAddress(addr);
      setOnchainVault(snap);
      const events = await QapitumVaultClient.fetchVaultEventHistory(publicClient, addr);
      setOnchainActivities(events);
      if (pqKeyPair) {
        const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
          publicKey: pqKeyPair.publicKey,
          seed: pqKeyPair.seed,
          snapshot: snap,
          publicClient
        });
        setLocalKeyOnchainValid(check.matchesVault);
      } else {
        setLocalKeyOnchainValid(false);
      }
    },
    [pqKeyPair, publicClient]
  );

  const connectedOwnerAddress: Address = wagmiAddress ?? DEFAULT_DEMO_OWNER;

  const generateFreshVaultIdentity = useCallback(() => {
    const kp = generatePqKeyPair("ML-DSA-44");
    const vault = DeterministicDemoVaultEngine.createInitialVault({
      ownerAddress: connectedOwnerAddress,
      publicKey: kp.publicKey,
      seed: kp.seed
    });
    setPqKeyPair(kp);
    setDemoVault(vault);
  }, [connectedOwnerAddress]);

  const lockActivePqKey = useCallback(() => {
    if (pqKeyPair) {
      zeroizeBytes(pqKeyPair.secretKey);
      zeroizeBytes(pqKeyPair.seed);
      setPqKeyPair(null);
      setLocalKeyOnchainValid(false);
    }
  }, [pqKeyPair]);

  const upsertBackupRecord = useCallback((nextRecord: StoredEncryptedKeyRecord) => {
    setStoredBackups((prev) => {
      const filtered = prev.filter((r) => r.pkBlobCodehash !== nextRecord.pkBlobCodehash);
      const updated = [nextRecord, ...filtered];
      persistStoredEncryptedBackups(updated);
      return updated;
    });
  }, []);

  const exportEncryptedKeyBackup = useCallback(
    async (
      passphrase: string,
      profile?: Argon2Profile
    ): Promise<EncryptedRecoveryBackupV1> => {
      if (!pqKeyPair) {
        throw new Error("Generate or unlock a post-quantum ML-DSA-44 keypair first.");
      }
      const kdfProfile = profile ?? resolveDefaultKdfProfile();
      const env = await createEncryptedBackup(pqKeyPair, passphrase, kdfProfile);
      const prepared = prepareMlDsa44PkBlob(pqKeyPair.publicKey, pqKeyPair.seed);
      const existing = storedBackups.find((r) => r.pkBlobCodehash === prepared.codehash);

      upsertBackupRecord({
        fingerprint: pqKeyPair.fingerprint,
        pkBlobCodehash: prepared.codehash,
        envelope: env,
        createdAt: new Date().toISOString(),
        restoreVerifiedAt: existing?.restoreVerifiedAt ?? null,
        associatedVaults: existing?.associatedVaults ?? []
      });
      return env;
    },
    [pqKeyPair, storedBackups, upsertBackupRecord]
  );

  const verifyBackupRestoreCheck = useCallback(
    async (passphrase: string, envelopeOverride?: EncryptedRecoveryBackupV1) => {
      const targetEnv = envelopeOverride ?? backupEnvelope;
      if (!targetEnv) {
        throw new Error("Create an encrypted recovery backup first.");
      }
      const restored = await restoreEncryptedBackup(targetEnv, passphrase);
      const prepared = prepareMlDsa44PkBlob(restored.publicKey, restored.seed);

      if (onchainVault && onchainVault.pkBlobCodehash !== prepared.codehash) {
        zeroizeBytes(restored.secretKey);
        zeroizeBytes(restored.seed);
        throw new Error(
          `Backup key codehash (${prepared.codehash.slice(0, 12)}...) does not match selected vault (${onchainVault.pkBlobCodehash.slice(0, 12)}...).`
        );
      }

      const existing = storedBackups.find((r) => r.pkBlobCodehash === prepared.codehash);
      upsertBackupRecord({
        fingerprint: restored.fingerprint,
        pkBlobCodehash: prepared.codehash,
        envelope: targetEnv,
        createdAt: existing?.createdAt ?? new Date().toISOString(),
        restoreVerifiedAt: new Date().toISOString(),
        associatedVaults:
          selectedVaultAddress && !existing?.associatedVaults.includes(selectedVaultAddress)
            ? [...(existing?.associatedVaults ?? []), selectedVaultAddress]
            : (existing?.associatedVaults ?? [])
      });

      setPqKeyPair(restored);
      setDemoVault((prev) =>
        prev ??
        DeterministicDemoVaultEngine.createInitialVault({
          ownerAddress: connectedOwnerAddress,
          publicKey: restored.publicKey,
          seed: restored.seed
        })
      );

      if (selectedVaultAddress && onchainVault && mode !== "demo") {
        const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
          publicKey: restored.publicKey,
          seed: restored.seed,
          snapshot: onchainVault,
          publicClient
        });
        setLocalKeyOnchainValid(check.matchesVault);
      }
    },
    [
      backupEnvelope,
      connectedOwnerAddress,
      mode,
      onchainVault,
      publicClient,
      selectedVaultAddress,
      storedBackups,
      upsertBackupRecord
    ]
  );

  const unlockStoredBackup = useCallback(
    async (pkBlobCodehashOrFingerprint: Hex, passphrase: string) => {
      const record = storedBackups.find(
        (r) =>
          r.pkBlobCodehash === pkBlobCodehashOrFingerprint ||
          r.fingerprint === pkBlobCodehashOrFingerprint
      );
      if (!record) {
        throw new Error("No matching encrypted backup found in local browser storage.");
      }
      await verifyBackupRestoreCheck(passphrase, record.envelope);
    },
    [storedBackups, verifyBackupRestoreCheck]
  );

  const importEncryptedKeyBackup = useCallback(
    async (envelope: EncryptedRecoveryBackupV1, passphrase: string) => {
      await verifyBackupRestoreCheck(passphrase, envelope);
    },
    [verifyBackupRestoreCheck]
  );

  const clearTxState = useCallback(() => {
    setTxState({
      status: "idle",
      label: null,
      txHash: null,
      explorerUrl: null,
      gasUsed: null,
      errorMessage: null
    });
  }, []);

  const deployOnchainVault = useCallback(async (): Promise<Address> => {
    QapitumVaultClient.assertWritePermitted(activeChainId);
    if (!deploymentConfig.releaseGates.financialWritesPermitted || !deploymentConfig.factoryAddress) {
      throw new Error(
        deploymentConfig.releaseGates.reasonIfBlocked ??
          "QapitumVaultFactory is not configured for this network."
      );
    }
    if (!pqKeyPair) {
      throw new Error("Activate or unlock your ML-DSA-44 signing key before deploying a vault.");
    }

    const walletClient = await getConnectedWalletClient();
    const owner = walletClient.account.address;
    const prepared = prepareMlDsa44PkBlob(pqKeyPair.publicKey, pqKeyPair.seed);

    try {
      setTxState({
        status: "awaiting_wallet",
        label: "Step 1/2: Confirm 20,545 B pkBlob deployment in wallet",
        txHash: null,
        explorerUrl: null,
        gasUsed: null,
        errorMessage: null
      });

      const blobHash = await walletClient.writeContract({
        address: deploymentConfig.factoryAddress,
        abi: QAPITUM_VAULT_FACTORY_ABI,
        functionName: "deployPkBlob",
        args: [prepared.blobHex]
      });

      setTxState({
        status: "submitted",
        label: "Step 1/2: Deploying ML-DSA-44 pkBlob data contract...",
        txHash: blobHash,
        explorerUrl: buildExplorerTxUrl(activeChainId, blobHash),
        gasUsed: null,
        errorMessage: null
      });

      const blobReceipt = await publicClient.waitForTransactionReceipt({ hash: blobHash });
      if (blobReceipt.status !== "success") {
        throw new Error("pkBlob deployment transaction reverted.");
      }

      const pkBlobAddress = ("0x" + blobReceipt.logs[0]!.topics[2]!.slice(26)) as Address;
      const onchainBlobCode = await publicClient.getBytecode({ address: pkBlobAddress });
      if (!onchainBlobCode || keccak256(onchainBlobCode) !== prepared.codehash) {
        throw new Error("Deployed pkBlob bytecode hash mismatch.");
      }

      const fCfg = await QapitumVaultClient.readFactoryConfig(
        publicClient,
        deploymentConfig.factoryAddress
      );
      const userSalt = keccak256(stringToHex(`qapitum-v1:${owner}:${pqKeyPair.fingerprint}`));
      const [predictedVault] = await publicClient.readContract({
        address: deploymentConfig.factoryAddress,
        abi: QAPITUM_VAULT_FACTORY_ABI,
        functionName: "predictVaultAddress",
        args: [owner, pkBlobAddress, prepared.codehash, userSalt]
      });

      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const enrollSig = QapitumVaultClient.signEnrollment({
        chainId: BigInt(activeChainId),
        predictedVault,
        strategyAddress: fCfg.morphoVault,
        protocolFeeBps: fCfg.defaultFeeBps,
        factoryAddress: deploymentConfig.factoryAddress,
        pkBlobCodehash: prepared.codehash,
        owner,
        deadline,
        secretKey: pqKeyPair.secretKey
      });

      setTxState({
        status: "awaiting_wallet",
        label: "Step 2/2: Confirm CREATE2 personal vault enrollment in wallet",
        txHash: blobHash,
        explorerUrl: buildExplorerTxUrl(activeChainId, blobHash),
        gasUsed: blobReceipt.gasUsed,
        errorMessage: null
      });

      const createHash = await walletClient.writeContract({
        address: deploymentConfig.factoryAddress,
        abi: QAPITUM_VAULT_FACTORY_ABI,
        functionName: "createVault",
        args: [
          owner,
          pkBlobAddress,
          prepared.codehash,
          userSalt,
          deadline,
          enrollSig.signatureHex
        ]
      });

      setTxState({
        status: "submitted",
        label: "Step 2/2: Verifying ML-DSA-44 enrollment & deploying personal vault...",
        txHash: createHash,
        explorerUrl: buildExplorerTxUrl(activeChainId, createHash),
        gasUsed: null,
        errorMessage: null
      });

      const createReceipt = await publicClient.waitForTransactionReceipt({ hash: createHash });
      if (createReceipt.status !== "success") {
        throw new Error("Vault creation transaction reverted.");
      }

      // Associate vault with stored encrypted backup if already created
      const existingRec = storedBackups.find((r) => r.pkBlobCodehash === prepared.codehash);
      if (existingRec && !existingRec.associatedVaults.includes(predictedVault)) {
        upsertBackupRecord({
          ...existingRec,
          associatedVaults: [...existingRec.associatedVaults, predictedVault]
        });
      }

      setSelectedVaultAddress(predictedVault);
      setTxState({
        status: "confirmed",
        label: `Personal vault deployed at ${predictedVault.slice(0, 10)}...`,
        txHash: createHash,
        explorerUrl: buildExplorerTxUrl(activeChainId, createHash),
        gasUsed: blobReceipt.gasUsed + createReceipt.gasUsed,
        errorMessage: null
      });

      await refreshOnchainState();
      return predictedVault;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Vault deployment failed";
      setTxState((prev) => ({
        ...prev,
        status: "error",
        errorMessage: msg
      }));
      throw err;
    }
  }, [
    activeChainId,
    deploymentConfig.factoryAddress,
    deploymentConfig.releaseGates.financialWritesPermitted,
    deploymentConfig.releaseGates.reasonIfBlocked,
    getConnectedWalletClient,
    pqKeyPair,
    publicClient,
    refreshOnchainState,
    storedBackups,
    upsertBackupRecord
  ]);

  const mintTestnetUsdgOnchain = useCallback(
    async (amountUsdg: number): Promise<Hex> => {
      QapitumVaultClient.assertWritePermitted(activeChainId);
      if (!deploymentConfig.assetAddress) {
        throw new Error("USDG token address is not configured on this network.");
      }
      const walletClient = await getConnectedWalletClient();
      const rawAmount = parseUnits(amountUsdg.toString(), 6);

      try {
        setTxState({
          status: "awaiting_wallet",
          label: `Confirm minting ${amountUsdg.toLocaleString()} test USDG`,
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null
        });

        const hash = await walletClient.writeContract({
          address: deploymentConfig.assetAddress,
          abi: TESTNET_USDG_ABI,
          functionName: "mint",
          args: [walletClient.account.address, rawAmount]
        });

        setTxState({
          status: "submitted",
          label: "Minting test USDG...",
          txHash: hash,
          explorerUrl: buildExplorerTxUrl(activeChainId, hash),
          gasUsed: null,
          errorMessage: null
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash });
        if (receipt.status !== "success") {
          throw new Error("Test USDG mint reverted.");
        }

        setTxState({
          status: "confirmed",
          label: `Minted ${amountUsdg.toLocaleString()} test USDG`,
          txHash: hash,
          explorerUrl: buildExplorerTxUrl(activeChainId, hash),
          gasUsed: receipt.gasUsed,
          errorMessage: null
        });

        await refreshOnchainState();
        return hash;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Faucet mint failed";
        setTxState((prev) => ({ ...prev, status: "error", errorMessage: msg }));
        throw err;
      }
    },
    [activeChainId, deploymentConfig.assetAddress, getConnectedWalletClient, publicClient, refreshOnchainState]
  );

  const depositOnchainUsdg = useCallback(
    async (amountUsdg: number): Promise<Hex> => {
      QapitumVaultClient.assertWritePermitted(activeChainId);
      if (!onchainVault) {
        throw new Error("Deploy or select your personal QapitumVault first.");
      }
      const isFirstDeposit =
        onchainVault.costBasisAssets === 0n && onchainVault.currentShares === 0n;
      const matchingBackup = storedBackups.find(
        (r) => r.pkBlobCodehash === onchainVault.pkBlobCodehash
      );
      if (isFirstDeposit && !matchingBackup?.restoreVerifiedAt) {
        throw new Error(
          "Create and verify your encrypted ML-DSA-44 recovery backup before making your first funded onchain deposit."
        );
      }

      const walletClient = await getConnectedWalletClient();
      const rawAssets = parseUnits(amountUsdg.toString(), 6);
      if (rawAssets <= 0n) {
        throw new Error("Enter a positive USDG deposit amount.");
      }

      try {
        const previewShares = await publicClient.readContract({
          address: onchainVault.morphoVault,
          abi: MORPHO_VAULT_V2_ABI,
          functionName: "previewDeposit",
          args: [rawAssets]
        });
        const minSharesOut = previewShares > 0n ? (previewShares * 9950n) / 10000n : 1n;

        setTxState({
          status: "awaiting_wallet",
          label: `Step 1/2: Approve exact ${amountUsdg.toLocaleString()} USDG for your vault (never unlimited)`,
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null
        });

        const approveHash = await walletClient.writeContract({
          address: onchainVault.asset,
          abi: ERC20_READ_WRITE_ABI,
          functionName: "approve",
          args: [onchainVault.vaultAddress, rawAssets]
        });

        setTxState({
          status: "submitted",
          label: "Step 1/2: Confirming exact ERC-20 allowance...",
          txHash: approveHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, approveHash),
          gasUsed: null,
          errorMessage: null
        });

        const approveReceipt = await publicClient.waitForTransactionReceipt({ hash: approveHash });
        if (approveReceipt.status !== "success") {
          throw new Error("USDG allowance approval reverted.");
        }

        setTxState({
          status: "awaiting_wallet",
          label: `Step 2/2: Confirm deposit of ${amountUsdg.toLocaleString()} USDG into QapitumVault`,
          txHash: approveHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, approveHash),
          gasUsed: approveReceipt.gasUsed,
          errorMessage: null
        });

        const depositHash = await walletClient.writeContract({
          address: onchainVault.vaultAddress,
          abi: QAPITUM_VAULT_ABI,
          functionName: "deposit",
          args: [rawAssets, minSharesOut]
        });

        setTxState({
          status: "submitted",
          label: "Step 2/2: Routing USDG into Morpho strategy via personal vault...",
          txHash: depositHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, depositHash),
          gasUsed: null,
          errorMessage: null
        });

        const depositReceipt = await publicClient.waitForTransactionReceipt({ hash: depositHash });
        if (depositReceipt.status !== "success") {
          throw new Error("Vault deposit transaction reverted.");
        }

        setTxState({
          status: "confirmed",
          label: `Deposited ${amountUsdg.toLocaleString()} USDG into vault`,
          txHash: depositHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, depositHash),
          gasUsed: approveReceipt.gasUsed + depositReceipt.gasUsed,
          errorMessage: null
        });

        await refreshOnchainState();
        return depositHash;
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Onchain deposit failed";
        setTxState((prev) => ({ ...prev, status: "error", errorMessage: msg }));
        throw err;
      }
    },
    [activeChainId, getConnectedWalletClient, onchainVault, publicClient, refreshOnchainState, storedBackups]
  );

  const signAndWithdrawOnchainUsdg = useCallback(
    async (params: {
      amountUsdg: number;
      recipient: Address;
      slippageBps?: number;
    }): Promise<{ txHash: Hex; netReceivedEstimate: bigint }> => {
      QapitumVaultClient.assertWritePermitted(activeChainId);
      if (!onchainVault) {
        throw new Error("Select a deployed QapitumVault first.");
      }
      if (!pqKeyPair) {
        throw new Error("Unlock your ML-DSA-44 signing key to authorize a withdrawal.");
      }

      const keyCheck = await QapitumVaultClient.verifyLocalKeyMatchesVault({
        publicKey: pqKeyPair.publicKey,
        seed: pqKeyPair.seed,
        snapshot: onchainVault,
        publicClient
      });
      if (!keyCheck.matchesVault) {
        throw new Error(keyCheck.reason ?? "Local ML-DSA-44 key does not match this vault.");
      }

      const walletClient = await getConnectedWalletClient();
      const rawAssets = parseUnits(params.amountUsdg.toString(), 6);
      if (rawAssets <= 0n || rawAssets > onchainVault.grossPositionAssets) {
        throw new Error("Withdrawal amount exceeds vault position.");
      }

      const sharesNeeded = await publicClient.readContract({
        address: onchainVault.morphoVault,
        abi: MORPHO_VAULT_V2_ABI,
        functionName: "previewWithdraw",
        args: [rawAssets]
      });
      const sharesToBurn =
        sharesNeeded > onchainVault.currentShares ? onchainVault.currentShares : sharesNeeded;

      const feeEstimate = calculateYieldFeeBreakdown({
        totalVaultShares: onchainVault.currentShares,
        sharesToBurn,
        grossAssetsOut: rawAssets,
        costBasisAssets: onchainVault.costBasisAssets,
        lossCarryforwardAssets: onchainVault.lossCarryforwardAssets,
        feeBps: onchainVault.feeBps,
        feeRecipientConfigured: onchainVault.feeBps > 0
      });

      const slippage = BigInt(params.slippageBps ?? 50);
      const minNetOut = (feeEstimate.netAssetsToRecipient * (10000n - slippage)) / 10000n;
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);

      const signed = QapitumVaultClient.signWithdrawal({
        chainId: BigInt(activeChainId),
        vault: onchainVault.vaultAddress,
        strategyAddress: onchainVault.morphoVault,
        protocolFeeBps: onchainVault.feeBps,
        assetAddress: onchainVault.asset,
        assets: rawAssets,
        recipient: params.recipient,
        minNetAssetsOut: minNetOut,
        nonce: onchainVault.nonce,
        deadline,
        secretKey: pqKeyPair.secretKey
      });

      try {
        setTxState({
          status: "awaiting_wallet",
          label: "Confirm broadcasting 2,420-byte ML-DSA-44 signed withdrawal",
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null
        });

        const txHash = await walletClient.writeContract({
          address: onchainVault.vaultAddress,
          abi: QAPITUM_VAULT_ABI,
          functionName: "withdrawAssets",
          args: [
            {
              amountOrShares: rawAssets,
              recipient: params.recipient,
              minNetAssetsOut: minNetOut,
              deadline,
              relayerFeeCap: 0n,
              relayerFee: 0n,
              designatedRelayer: zeroAddress
            },
            signed.signatureHex
          ]
        });

        setTxState({
          status: "submitted",
          label: "Verifying NIST FIPS 204 ML-DSA-44 lattice signature onchain...",
          txHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, txHash),
          gasUsed: null,
          errorMessage: null
        });

        const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
        if (receipt.status !== "success") {
          throw new Error("ML-DSA-44 withdrawal transaction reverted.");
        }

        setTxState({
          status: "confirmed",
          label: `Withdrew $${(Number(feeEstimate.netAssetsToRecipient) / 1e6).toFixed(2)} USDG to ${params.recipient.slice(0, 8)}...`,
          txHash,
          explorerUrl: buildExplorerTxUrl(activeChainId, txHash),
          gasUsed: receipt.gasUsed,
          errorMessage: null
        });

        await refreshOnchainState();
        return { txHash, netReceivedEstimate: feeEstimate.netAssetsToRecipient };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Onchain withdrawal failed";
        setTxState((prev) => ({ ...prev, status: "error", errorMessage: msg }));
        throw err;
      }
    },
    [activeChainId, getConnectedWalletClient, onchainVault, pqKeyPair, publicClient, refreshOnchainState]
  );

  // Demo mode handlers
  const depositDemoUsdg = useCallback(
    (amountUsdg: number) => {
      if (mode === "mainnet-read-only") {
        QapitumVaultClient.assertWritePermitted(4663);
      }
      if (!demoVault) {
        throw new Error("Initialize your local ML-DSA-44 vault identity first.");
      }
      const raw = BigInt(Math.round(amountUsdg * 1_000_000));
      setDemoVault((prev) => (prev ? DeterministicDemoVaultEngine.deposit(prev, raw) : prev));
    },
    [demoVault, mode]
  );

  const simulateDemoYield = useCallback((bps: number) => {
    setDemoVault((prev) =>
      prev ? DeterministicDemoVaultEngine.simulateYieldBps(prev, bps) : prev
    );
  }, []);

  const signAndWithdrawDemoUsdg = useCallback(
    (params: { amountUsdg: number; recipient: Address; tamperSignatureBit?: boolean }) => {
      if (mode === "mainnet-read-only") {
        QapitumVaultClient.assertWritePermitted(4663);
      }
      if (!pqKeyPair || !demoVault) {
        throw new Error("Active ML-DSA-44 keypair and enrolled vault required.");
      }
      const rawAssets = BigInt(Math.round(params.amountUsdg * 1_000_000));
      const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
      const signed = QapitumVaultClient.signWithdrawal({
        chainId: 31337n,
        vault: demoVault.vaultAddress,
        strategyAddress: demoVault.strategyAddress,
        protocolFeeBps: demoVault.feeBps,
        assetAddress: demoVault.assetAddress,
        assets: rawAssets,
        recipient: params.recipient,
        minNetAssetsOut: 1n,
        nonce: demoVault.nonce,
        deadline,
        secretKey: pqKeyPair.secretKey
      });

      const sigBytes = new Uint8Array(signed.signature);
      if (params.tamperSignatureBit) {
        sigBytes[42] = (sigBytes[42] ?? 0) ^ 0x01;
      }

      const { nextState, breakdown } = DeterministicDemoVaultEngine.executeVerifiedWithdrawal({
        state: demoVault,
        canonicalMessage: signed.message,
        pqSignature: sigBytes
      });

      setDemoVault(nextState);
      return {
        breakdown,
        signatureHex: signed.signatureHex,
        messageHex: signed.messageHex
      };
    },
    [demoVault, mode, pqKeyPair]
  );

  const rotateDemoPqKey = useCallback(() => {
    if (!pqKeyPair || !demoVault) {
      throw new Error("Active ML-DSA-44 keypair and enrolled vault required.");
    }
    const nextKp = generatePqKeyPair("ML-DSA-44");
    const nextVaultPreview = DeterministicDemoVaultEngine.createInitialVault({
      ownerAddress: connectedOwnerAddress,
      publicKey: nextKp.publicKey,
      seed: nextKp.seed,
      feeBps: demoVault.feeBps
    });

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 3600);
    const signedRotation = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: demoVault.vaultAddress,
        action: QapitumAuthAction.ROTATE_PQ_KEY,
        strategyAddress: demoVault.strategyAddress,
        protocolFeeBps: demoVault.feeBps,
        targetAddress: nextVaultPreview.pkBlobAddress,
        primaryAmount: BigInt(nextVaultPreview.pkBlobCodehash),
        recipient: connectedOwnerAddress,
        minOutput: 0n,
        nonce: demoVault.nonce,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: zeroAddress
      },
      pqKeyPair.secretKey
    );

    const updatedVault = DeterministicDemoVaultEngine.rotatePqKey({
      state: demoVault,
      newPublicKey: nextKp.publicKey,
      newSeed: nextKp.seed,
      canonicalMessage: signedRotation.message,
      currentKeySignature: signedRotation.signature
    });

    setPqKeyPair(nextKp);
    setDemoVault(updatedVault);

    return { newFingerprint: nextKp.fingerprint, signatureHex: signedRotation.signatureHex };
  }, [connectedOwnerAddress, demoVault, pqKeyPair]);

  const statuses = useMemo<VaultSecurityStatuses>(() => {
    const networkSupportedForWrites = wagmiChainId === 31337 || wagmiChainId === 46630;
    const contractsConfigured = Boolean(deploymentConfig.factoryAddress);
    const vaultDeployed = mode === "demo" ? Boolean(demoVault) : Boolean(onchainVault);
    const pqConfiguredOnchain =
      mode === "demo"
        ? Boolean(demoVault?.pkBlobCodehash)
        : Boolean(onchainVault && onchainVault.pkBlobCodehash !== ("0x" + "00".repeat(32)));
    const localSigningKeyUnlocked = Boolean(pqKeyPair);
    const localKeyMatchesVault =
      mode === "demo"
        ? Boolean(pqKeyPair && demoVault && activeKeyCodehash === demoVault.pkBlobCodehash)
        : Boolean(pqKeyPair && onchainVault && localKeyOnchainValid);
    const lockedBackupAvailableForVault = Boolean(
      onchainVault &&
        !localKeyMatchesVault &&
        storedBackups.some((r) => r.pkBlobCodehash === onchainVault.pkBlobCodehash)
    );
    const targetCodehash =
      mode === "demo"
        ? (demoVault?.pkBlobCodehash ?? activeKeyCodehash)
        : (onchainVault?.pkBlobCodehash ?? activeKeyCodehash);
    const recoveryVerified = Boolean(
      targetCodehash &&
        storedBackups.some(
          (r) => r.pkBlobCodehash === targetCodehash && Boolean(r.restoreVerifiedAt)
        )
    );
    const readOnlyNoLocalKey =
      mode !== "demo" && Boolean(onchainVault) && !localKeyMatchesVault;

    return {
      walletConnected: Boolean(isConnected && wagmiAddress),
      networkSupportedForWrites,
      contractsConfigured,
      vaultDeployed,
      pqConfiguredOnchain,
      localSigningKeyUnlocked,
      localKeyMatchesVault,
      lockedBackupAvailableForVault,
      recoveryVerified,
      readOnlyNoLocalKey
    };
  }, [
    activeKeyCodehash,
    demoVault,
    deploymentConfig.factoryAddress,
    isConnected,
    localKeyOnchainValid,
    mode,
    onchainVault,
    pqKeyPair,
    storedBackups,
    wagmiAddress,
    wagmiChainId
  ]);

  const value = useMemo<QapitumContextValue>(
    () => ({
      mode,
      setMode,
      isWalletConnected: Boolean(isConnected && wagmiAddress),
      walletAddress: wagmiAddress ?? null,
      walletChainId: wagmiChainId ?? null,
      connectorName: connector?.name ?? null,
      connectModalOpen,
      setConnectModalOpen,
      disconnectWallet,
      switchOrAddNetwork,
      activeChainId,
      deploymentConfig,
      updateRuntimeDeployment,
      resetRuntimeDeployment,
      discoveredVaults,
      selectedVaultAddress,
      selectVaultAddress: setSelectedVaultAddress,
      inspectManualVaultAddress,
      onchainVault,
      onchainActivities,
      walletOnchainUsdgBalance,
      walletNativeEthBalance,
      onchainLoading,
      refreshOnchainState,
      txState,
      clearTxState,
      deployOnchainVault,
      mintTestnetUsdgOnchain,
      depositOnchainUsdg,
      signAndWithdrawOnchainUsdg,
      connectedOwnerAddress,
      pqKeyPair,
      activeKeyCodehash,
      backupEnvelope,
      storedBackups,
      statuses,
      generateFreshVaultIdentity,
      lockActivePqKey,
      exportEncryptedKeyBackup,
      verifyBackupRestoreCheck,
      unlockStoredBackup,
      importEncryptedKeyBackup,
      demoVault,
      liveTelemetry,
      telemetryLoading,
      refreshTelemetry,
      depositDemoUsdg,
      simulateDemoYield,
      signAndWithdrawDemoUsdg,
      rotateDemoPqKey
    }),
    [
      activeChainId,
      activeKeyCodehash,
      backupEnvelope,
      clearTxState,
      connectModalOpen,
      connectedOwnerAddress,
      connector?.name,
      demoVault,
      deployOnchainVault,
      deploymentConfig,
      depositDemoUsdg,
      depositOnchainUsdg,
      disconnectWallet,
      discoveredVaults,
      exportEncryptedKeyBackup,
      generateFreshVaultIdentity,
      importEncryptedKeyBackup,
      inspectManualVaultAddress,
      isConnected,
      liveTelemetry,
      lockActivePqKey,
      mintTestnetUsdgOnchain,
      mode,
      onchainActivities,
      onchainLoading,
      onchainVault,
      pqKeyPair,
      refreshOnchainState,
      refreshTelemetry,
      resetRuntimeDeployment,
      rotateDemoPqKey,
      selectedVaultAddress,
      setMode,
      signAndWithdrawDemoUsdg,
      signAndWithdrawOnchainUsdg,
      simulateDemoYield,
      statuses,
      storedBackups,
      switchOrAddNetwork,
      telemetryLoading,
      txState,
      unlockStoredBackup,
      updateRuntimeDeployment,
      verifyBackupRestoreCheck,
      wagmiAddress,
      wagmiChainId,
      walletNativeEthBalance,
      walletOnchainUsdgBalance
    ]
  );

  return <QapitumAppContext.Provider value={value}>{children}</QapitumAppContext.Provider>;
}

export function useQapitumApp(): QapitumContextValue {
  const ctx = useContext(QapitumAppContext);
  if (!ctx) throw new Error("useQapitumApp must be used inside QapitumAppProvider");
  return ctx;
}

export { QAPITUM_FEE_POLICY };
