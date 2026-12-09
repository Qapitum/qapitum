"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  createPublicClient,
  createWalletClient,
  custom,
  formatUnits,
  http,
  keccak256,
  parseAbiItem,
  parseUnits,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {
  useAccount,
  useConnect,
  useConnectors,
  useDisconnect,
  useSwitchChain,
} from "wagmi";
import {
  createEncryptedBackup,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  restoreEncryptedBackup,
  zeroizeBytes,
  type EncryptedRecoveryBackupV1,
  type QapitumPqKeyPair,
} from "@qapitum/crypto";
import {
  ERC20_READ_WRITE_ABI,
  MORPHO_VAULT_V2_ABI,
  QAPITUM_VAULT_ABI,
  QapitumVaultClient,
  fetchLiveRobinhoodMorphoTelemetry,
  type LiveMorphoMarketTelemetry,
  type OnchainVaultActivityEvent,
  type OnchainVaultSnapshot,
} from "@qapitum/sdk";
import {
  localAnvilChain,
  robinhoodMainnetChain,
  robinhoodTestnetChain,
} from "@qapitum/config";
import {
  buildExplorerTxUrl,
  getDefaultPreferredChainId,
  getDeploymentConfig,
  saveRuntimeDeploymentOverride,
  type ChainDeploymentConfig,
  type RuntimeDeploymentOverride,
  type SupportedQapitumChainId,
} from "@/lib/deployments";

export interface TxStatusState {
  status: "idle" | "awaiting_wallet" | "submitted" | "confirmed" | "reverted" | "error";
  label: string | null;
  txHash: Hex | null;
  explorerUrl: string | null;
  gasUsed: bigint | null;
  errorMessage: string | null;
}

export interface ConnectedWalletOption {
  id: string;
  name: string;
  type: string;
}

interface EIP1193ProviderLike {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

interface QapitumAppContextValue {
  activeChainId: SupportedQapitumChainId;
  setPreferredChainId: (chainId: SupportedQapitumChainId) => Promise<void>;
  switchToRobinhoodChain: () => Promise<void>;
  deploymentConfig: ChainDeploymentConfig;

  isWalletConnected: boolean;
  walletAddress: Address | null;
  walletChainId: number | null;
  walletMatchesActiveChain: boolean;
  availableWallets: ConnectedWalletOption[];
  connectModalOpen: boolean;
  setConnectModalOpen: (open: boolean) => void;
  connectWithConnector: (connectorId: string) => Promise<void>;
  disconnectEvmWallet: () => Promise<void>;

  pqKeyPair: QapitumPqKeyPair | null;
  activeKeyCodehash: Hex | null;
  backupEnvelope: EncryptedRecoveryBackupV1 | null;
  backupConfirmed: boolean;
  generateFreshVaultIdentity: () => void;
  lockActivePqKey: () => void;
  unlockStoredBackup: (passphrase: string) => Promise<void>;
  exportEncryptedKeyBackup: (passphrase: string) => Promise<EncryptedRecoveryBackupV1>;
  verifyBackupRestoreCheck: (passphrase: string) => Promise<boolean>;
  importEncryptedKeyBackup: (
    backup: EncryptedRecoveryBackupV1,
    passphrase: string
  ) => Promise<void>;
  clearStoredEncryptedBackup: () => void;

  walletOnchainUsdgBalance: bigint;
  walletNativeEthBalance: bigint;
  directStakedShares: bigint;
  directStakedAssets: bigint;
  directStakeActivities: OnchainVaultActivityEvent[];
  stakeDirectUsdg: (amountUsdg: number) => Promise<Hex>;
  unstakeDirectUsdg: (params: {
    amountUsdg: number;
    recipient: Address;
    redeemAll?: boolean;
  }) => Promise<Hex>;

  discoveredVaultAddresses: Address[];
  selectedVaultAddress: Address | null;
  setSelectedVaultAddress: (vault: Address | null) => void;
  onchainVault: OnchainVaultSnapshot | null;
  onchainActivities: OnchainVaultActivityEvent[];
  onchainLoading: boolean;
  txState: TxStatusState;
  clearTxState: () => void;
  refreshOnchainState: () => Promise<void>;
  deployOnchainVault: () => Promise<Address>;
  depositOnchainUsdg: (amountUsdg: number) => Promise<Hex>;
  signAndWithdrawOnchainUsdg: (params: {
    amountUsdg: number;
    recipient: Address;
    redeemAll?: boolean;
  }) => Promise<{ txHash: Hex; signatureBytes: number }>;
  saveCustomNetworkDeployment: (
    chainId: SupportedQapitumChainId,
    override: RuntimeDeploymentOverride
  ) => void;
  resetCustomNetworkDeployment: (chainId: SupportedQapitumChainId) => void;

  liveTelemetry: LiveMorphoMarketTelemetry | null;
  telemetryLoading: boolean;
  telemetryError: string | null;
  refreshTelemetry: () => Promise<void>;
}

const ENCRYPTED_KEY_STORAGE_KEY = "qapitum.encryptedPqBackup.v2";
const BACKUP_CONFIRMED_FP_KEY = "qapitum.backupConfirmedFp.v2";
const PREFERRED_CHAIN_KEY = "qapitum.preferredChainId.v2";

const QapitumAppContext = createContext<QapitumAppContextValue | null>(null);

function resolveViemChain(chainId: SupportedQapitumChainId) {
  if (chainId === 4663) return robinhoodMainnetChain;
  if (chainId === 46630) return robinhoodTestnetChain;
  return localAnvilChain;
}

function cleanWalletError(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const firstLine = err.message.split("\n")[0] ?? err.message;
  if (/User rejected|user rejected|ACTION_REJECTED/i.test(firstLine)) {
    return "Transaction or signature request was cancelled in your wallet.";
  }
  return firstLine.slice(0, 260);
}

export function QapitumAppProvider({ children }: { children: React.ReactNode }) {
  const { address: evmAddress, isConnected: evmConnected, chainId: evmChainId, connector } =
    useAccount();
  const connectors = useConnectors();
  const { connectAsync } = useConnect();
  const { disconnectAsync } = useDisconnect();
  const { switchChainAsync } = useSwitchChain();

  const [preferredChainId, setPreferredChainIdState] = useState<SupportedQapitumChainId>(() =>
    getDefaultPreferredChainId()
  );
  const [configRevision, setConfigRevision] = useState(0);
  const [connectModalOpen, setConnectModalOpen] = useState(false);

  const [pqKeyPair, setPqKeyPair] = useState<QapitumPqKeyPair | null>(null);
  const [backupEnvelope, setBackupEnvelope] = useState<EncryptedRecoveryBackupV1 | null>(null);
  const [confirmedFingerprint, setConfirmedFingerprint] = useState<string | null>(null);

  const [walletOnchainUsdgBalance, setWalletOnchainUsdgBalance] = useState<bigint>(0n);
  const [walletNativeEthBalance, setWalletNativeEthBalance] = useState<bigint>(0n);
  const [directStakedShares, setDirectStakedShares] = useState<bigint>(0n);
  const [directStakedAssets, setDirectStakedAssets] = useState<bigint>(0n);
  const [directStakeActivities, setDirectStakeActivities] = useState<OnchainVaultActivityEvent[]>(
    []
  );

  const [discoveredVaultAddresses, setDiscoveredVaultAddresses] = useState<Address[]>([]);
  const [selectedVaultAddress, setSelectedVaultAddress] = useState<Address | null>(null);
  const [onchainVault, setOnchainVault] = useState<OnchainVaultSnapshot | null>(null);
  const [onchainActivities, setOnchainActivities] = useState<OnchainVaultActivityEvent[]>([]);
  const [onchainLoading, setOnchainLoading] = useState(false);
  const [txState, setTxState] = useState<TxStatusState>({
    status: "idle",
    label: null,
    txHash: null,
    explorerUrl: null,
    gasUsed: null,
    errorMessage: null,
  });

  const [liveTelemetry, setLiveTelemetry] = useState<LiveMorphoMarketTelemetry | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);
  const [telemetryError, setTelemetryError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const savedBackup = window.localStorage.getItem(ENCRYPTED_KEY_STORAGE_KEY);
    if (savedBackup) {
      try {
        setBackupEnvelope(JSON.parse(savedBackup) as EncryptedRecoveryBackupV1);
      } catch {
        // ignore corrupted local entry
      }
    }
    const savedFp = window.localStorage.getItem(BACKUP_CONFIRMED_FP_KEY);
    if (savedFp) {
      setConfirmedFingerprint(savedFp);
    }
    const savedChain = Number(window.localStorage.getItem(PREFERRED_CHAIN_KEY) ?? "");
    if (savedChain === 4663 || savedChain === 46630 || savedChain === 31337) {
      setPreferredChainIdState(savedChain);
    }
  }, []);

  const activeChainId: SupportedQapitumChainId = useMemo(() => {
    if (evmChainId === 4663 || evmChainId === 46630 || evmChainId === 31337) {
      return evmChainId;
    }
    return preferredChainId;
  }, [evmChainId, preferredChainId]);

  const deploymentConfig = useMemo(() => {
    void configRevision;
    return getDeploymentConfig(activeChainId);
  }, [activeChainId, configRevision]);

  const walletMatchesActiveChain = Boolean(evmConnected && evmChainId === activeChainId);

  const activeKeyCodehash: Hex | null = useMemo(() => {
    if (!pqKeyPair) return null;
    try {
      return prepareMlDsa44PkBlob(pqKeyPair.publicKey, pqKeyPair.seed).codehash;
    } catch {
      return null;
    }
  }, [pqKeyPair]);

  const availableWallets = useMemo<ConnectedWalletOption[]>(() => {
    const seen = new Set<string>();
    const list: ConnectedWalletOption[] = [];
    for (const c of connectors) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      list.push({
        id: c.id,
        name: c.name,
        type: c.type,
      });
    }
    return list;
  }, [connectors]);

  const switchToRobinhoodChain = useCallback(async () => {
    setPreferredChainIdState(4663);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(PREFERRED_CHAIN_KEY, "4663");
    }
    if (!evmConnected) return;
    try {
      await switchChainAsync({ chainId: 4663 });
    } catch (switchErr) {
      if (connector) {
        try {
          const provider = (await connector.getProvider()) as EIP1193ProviderLike;
          await provider.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: "0x1237",
                chainName: "Robinhood Chain",
                nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
                rpcUrls: ["https://rpc.mainnet.chain.robinhood.com"],
                blockExplorerUrls: ["https://robinhoodchain.blockscout.com"],
              },
            ],
          });
          await provider.request({
            method: "wallet_switchEthereumChain",
            params: [{ chainId: "0x1237" }],
          });
        } catch {
          throw switchErr;
        }
      } else {
        throw switchErr;
      }
    }
  }, [connector, evmConnected, switchChainAsync]);

  const setPreferredChainId = useCallback(
    async (chainId: SupportedQapitumChainId) => {
      if (chainId === 4663) {
        await switchToRobinhoodChain();
        return;
      }
      setPreferredChainIdState(chainId);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(PREFERRED_CHAIN_KEY, String(chainId));
      }
      if (evmConnected && evmChainId !== chainId) {
        try {
          await switchChainAsync({ chainId });
        } catch {
          // user confirms switch when sending tx
        }
      }
    },
    [evmChainId, evmConnected, switchChainAsync, switchToRobinhoodChain]
  );

  const connectWithConnector = useCallback(
    async (connectorId: string) => {
      const target = connectors.find((c) => c.id === connectorId);
      if (!target) {
        throw new Error(`Wallet connector "${connectorId}" not found.`);
      }
      await connectAsync({ connector: target });
      setConnectModalOpen(false);
    },
    [connectAsync, connectors]
  );

  const disconnectEvmWallet = useCallback(async () => {
    await disconnectAsync();
    setDiscoveredVaultAddresses([]);
    setSelectedVaultAddress(null);
    setOnchainVault(null);
    setOnchainActivities([]);
    setDirectStakedShares(0n);
    setDirectStakedAssets(0n);
    setDirectStakeActivities([]);
    setWalletOnchainUsdgBalance(0n);
    setWalletNativeEthBalance(0n);
  }, [disconnectAsync]);

  const buildPublicClient = useCallback(() => {
    const chain = resolveViemChain(deploymentConfig.chainId);
    return createPublicClient({
      chain,
      transport: http(deploymentConfig.rpcUrl, { batch: true, timeout: 12_000 }),
    });
  }, [deploymentConfig.chainId, deploymentConfig.rpcUrl]);

  const ensureWalletOnActiveChain = useCallback(async () => {
    if (!evmConnected || !evmAddress || !connector) {
      throw new Error("Connect your EVM wallet first.");
    }
    if (evmChainId !== deploymentConfig.chainId) {
      if (deploymentConfig.chainId === 4663) {
        await switchToRobinhoodChain();
      } else {
        await switchChainAsync({ chainId: deploymentConfig.chainId });
      }
    }
  }, [
    connector,
    deploymentConfig.chainId,
    evmAddress,
    evmChainId,
    evmConnected,
    switchChainAsync,
    switchToRobinhoodChain,
  ]);

  const buildWalletClient = useCallback(async () => {
    await ensureWalletOnActiveChain();
    if (!evmAddress || !connector) {
      throw new Error("Connect your EVM wallet first.");
    }
    const provider = (await connector.getProvider()) as EIP1193ProviderLike;
    const chain = resolveViemChain(deploymentConfig.chainId);
    return createWalletClient({
      account: evmAddress,
      chain,
      transport: custom(provider),
    });
  }, [connector, deploymentConfig.chainId, ensureWalletOnActiveChain, evmAddress]);

  const refreshTelemetry = useCallback(async () => {
    setTelemetryLoading(true);
    setTelemetryError(null);
    try {
      const snapshot = await fetchLiveRobinhoodMorphoTelemetry();
      setLiveTelemetry(snapshot);
    } catch (err) {
      setTelemetryError(err instanceof Error ? err.message : "Failed to fetch live telemetry");
    } finally {
      setTelemetryLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshTelemetry();
  }, [refreshTelemetry]);

  const refreshOnchainState = useCallback(async () => {
    if (!evmAddress) {
      setWalletOnchainUsdgBalance(0n);
      setWalletNativeEthBalance(0n);
      setDirectStakedShares(0n);
      setDirectStakedAssets(0n);
      setDirectStakeActivities([]);
      setDiscoveredVaultAddresses([]);
      setOnchainVault(null);
      setOnchainActivities([]);
      return;
    }

    setOnchainLoading(true);
    try {
      const publicClient = buildPublicClient();

      const ethBalPromise = publicClient.getBalance({ address: evmAddress }).catch(() => 0n);
      const usdgBalPromise = deploymentConfig.usdgAddress
        ? publicClient
            .readContract({
              address: deploymentConfig.usdgAddress,
              abi: ERC20_READ_WRITE_ABI,
              functionName: "balanceOf",
              args: [evmAddress],
            })
            .catch(() => 0n)
        : Promise.resolve(0n);

      const directSharesPromise = deploymentConfig.morphoVaultAddress
        ? publicClient
            .readContract({
              address: deploymentConfig.morphoVaultAddress,
              abi: MORPHO_VAULT_V2_ABI,
              functionName: "balanceOf",
              args: [evmAddress],
            })
            .catch(() => 0n)
        : Promise.resolve(0n);

      const [ethBal, usdgBal, shares] = await Promise.all([
        ethBalPromise,
        usdgBalPromise,
        directSharesPromise,
      ]);

      setWalletNativeEthBalance(ethBal);
      setWalletOnchainUsdgBalance(usdgBal);
      setDirectStakedShares(shares);

      if (shares > 0n && deploymentConfig.morphoVaultAddress) {
        const stakedAssets = await publicClient
          .readContract({
            address: deploymentConfig.morphoVaultAddress,
            abi: MORPHO_VAULT_V2_ABI,
            functionName: "convertToAssets",
            args: [shares],
          })
          .catch(() => 0n);
        setDirectStakedAssets(stakedAssets);
      } else {
        setDirectStakedAssets(0n);
      }

      if (deploymentConfig.morphoVaultAddress) {
        try {
          const headBlock = await publicClient.getBlockNumber();
          const fromBlock = headBlock > 40_000n ? headBlock - 40_000n : 0n;
          const [stakeLogs, unstakeLogs] = await Promise.all([
            publicClient.getLogs({
              address: deploymentConfig.morphoVaultAddress,
              event: parseAbiItem(
                "event Deposit(address indexed sender, address indexed owner, uint256 assets, uint256 shares)"
              ),
              args: { owner: evmAddress },
              fromBlock,
              toBlock: "latest",
            }),
            publicClient.getLogs({
              address: deploymentConfig.morphoVaultAddress,
              event: parseAbiItem(
                "event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)"
              ),
              args: { owner: evmAddress },
              fromBlock,
              toBlock: "latest",
            }),
          ]);

          const parsedDirect: OnchainVaultActivityEvent[] = [];
          for (const log of stakeLogs) {
            if (!log.transactionHash || log.blockNumber === null) continue;
            parsedDirect.push({
              id: `${log.transactionHash}-${log.logIndex ?? 0}`,
              blockNumber: log.blockNumber,
              txHash: log.transactionHash,
              type: "deposited",
              summary: `Staked USDG into Steakhouse USDG (${Number(formatUnits(log.args.shares ?? 0n, 18)).toFixed(4)} steakUSDG shares minted)`,
              assetsUsdg: Number(formatUnits(log.args.assets ?? 0n, 6)).toFixed(2),
              submitter: log.args.sender,
            });
          }
          for (const log of unstakeLogs) {
            if (!log.transactionHash || log.blockNumber === null) continue;
            parsedDirect.push({
              id: `${log.transactionHash}-${log.logIndex ?? 0}`,
              blockNumber: log.blockNumber,
              txHash: log.transactionHash,
              type: "withdrawn",
              summary: `Withdrew USDG from Steakhouse USDG to ${(log.args.receiver ?? evmAddress).slice(0, 8)}...`,
              assetsUsdg: Number(formatUnits(log.args.assets ?? 0n, 6)).toFixed(2),
              recipient: log.args.receiver,
              submitter: log.args.sender,
            });
          }
          parsedDirect.sort((a, b) => Number(b.blockNumber - a.blockNumber));
          setDirectStakeActivities(parsedDirect);
        } catch {
          // RPC log range limit fallback
        }
      }

      if (!deploymentConfig.factoryAddress) {
        setDiscoveredVaultAddresses([]);
        setOnchainVault(null);
        setOnchainActivities([]);
        return;
      }

      const vaults = await QapitumVaultClient.discoverVaultsByOwner(
        publicClient,
        deploymentConfig.factoryAddress,
        evmAddress
      );
      setDiscoveredVaultAddresses(vaults);

      const activeVault =
        selectedVaultAddress &&
        vaults.some((v) => v.toLowerCase() === selectedVaultAddress.toLowerCase())
          ? selectedVaultAddress
          : vaults[vaults.length - 1] ?? null;

      setSelectedVaultAddress(activeVault);

      if (!activeVault) {
        setOnchainVault(null);
        setOnchainActivities([]);
        return;
      }

      const [snapshot, events] = await Promise.all([
        QapitumVaultClient.readVaultOnchain(publicClient, activeVault),
        QapitumVaultClient.fetchVaultEventHistory(publicClient, activeVault),
      ]);
      setOnchainVault(snapshot);
      setOnchainActivities(events);
    } catch {
      // RPC temporarily unreachable
    } finally {
      setOnchainLoading(false);
    }
  }, [
    buildPublicClient,
    deploymentConfig.factoryAddress,
    deploymentConfig.morphoVaultAddress,
    deploymentConfig.usdgAddress,
    evmAddress,
    selectedVaultAddress,
  ]);

  useEffect(() => {
    void refreshOnchainState();
  }, [refreshOnchainState]);

  const backupConfirmed = useMemo(() => {
    if (!pqKeyPair || !confirmedFingerprint) return false;
    return pqKeyPair.fingerprint.toLowerCase() === confirmedFingerprint.toLowerCase();
  }, [confirmedFingerprint, pqKeyPair]);

  const generateFreshVaultIdentity = useCallback(() => {
    const generated = generatePqKeyPair("ML-DSA-44");
    setPqKeyPair(generated);
  }, []);

  const lockActivePqKey = useCallback(() => {
    setPqKeyPair((prev) => {
      if (prev) {
        zeroizeBytes(prev.secretKey);
        zeroizeBytes(prev.seed);
      }
      return null;
    });
  }, []);

  const exportEncryptedKeyBackup = useCallback(
    async (passphrase: string): Promise<EncryptedRecoveryBackupV1> => {
      if (!pqKeyPair) {
        throw new Error("Generate or unlock your ML-DSA-44 keypair before sealing a backup.");
      }
      const envelope = await createEncryptedBackup(pqKeyPair, passphrase, "interactive");
      setBackupEnvelope(envelope);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(ENCRYPTED_KEY_STORAGE_KEY, JSON.stringify(envelope, null, 2));
      }
      return envelope;
    },
    [pqKeyPair]
  );

  const verifyBackupRestoreCheck = useCallback(
    async (passphrase: string): Promise<boolean> => {
      if (!backupEnvelope) {
        throw new Error("Seal an encrypted backup first before verifying passphrase decryption.");
      }
      const restored = await restoreEncryptedBackup(backupEnvelope, passphrase);
      if (pqKeyPair && restored.fingerprint.toLowerCase() !== pqKeyPair.fingerprint.toLowerCase()) {
        throw new Error("Decrypted backup fingerprint does not match active in-memory key.");
      }
      setPqKeyPair(restored);
      setConfirmedFingerprint(restored.fingerprint);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(BACKUP_CONFIRMED_FP_KEY, restored.fingerprint);
      }
      return true;
    },
    [backupEnvelope, pqKeyPair]
  );

  const unlockStoredBackup = useCallback(
    async (passphrase: string) => {
      if (!backupEnvelope) {
        throw new Error("No encrypted key backup found in browser storage.");
      }
      await verifyBackupRestoreCheck(passphrase);
    },
    [backupEnvelope, verifyBackupRestoreCheck]
  );

  const importEncryptedKeyBackup = useCallback(
    async (backup: EncryptedRecoveryBackupV1, passphrase: string) => {
      const restored = await restoreEncryptedBackup(backup, passphrase);
      setPqKeyPair(restored);
      setBackupEnvelope(backup);
      setConfirmedFingerprint(restored.fingerprint);
      if (typeof window !== "undefined") {
        window.localStorage.setItem(ENCRYPTED_KEY_STORAGE_KEY, JSON.stringify(backup, null, 2));
        window.localStorage.setItem(BACKUP_CONFIRMED_FP_KEY, restored.fingerprint);
      }
    },
    []
  );

  const clearStoredEncryptedBackup = useCallback(() => {
    lockActivePqKey();
    setBackupEnvelope(null);
    setConfirmedFingerprint(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(ENCRYPTED_KEY_STORAGE_KEY);
      window.localStorage.removeItem(BACKUP_CONFIRMED_FP_KEY);
    }
  }, [lockActivePqKey]);

  const clearTxState = useCallback(() => {
    setTxState({
      status: "idle",
      label: null,
      txHash: null,
      explorerUrl: null,
      gasUsed: null,
      errorMessage: null,
    });
  }, []);

  const stakeDirectUsdg = useCallback(
    async (amountUsdg: number): Promise<Hex> => {
      if (!evmAddress) {
        throw new Error("Connect your EVM wallet first.");
      }
      if (!deploymentConfig.usdgAddress || !deploymentConfig.morphoVaultAddress) {
        throw new Error("USDG and Steakhouse USDG contracts are not configured on this network.");
      }
      if (!Number.isFinite(amountUsdg) || amountUsdg <= 0) {
        throw new Error("Enter a positive USDG amount to stake.");
      }

      const rawAssets = parseUnits(amountUsdg.toFixed(6), 6);
      if (walletOnchainUsdgBalance < rawAssets) {
        throw new Error(
          `Insufficient wallet USDG balance (${Number(formatUnits(walletOnchainUsdgBalance, 6)).toFixed(2)} USDG available).`
        );
      }

      try {
        const publicClient = buildPublicClient();
        const walletClient = await buildWalletClient();
        let totalGas = 0n;

        const currentAllowance = await publicClient.readContract({
          address: deploymentConfig.usdgAddress,
          abi: ERC20_READ_WRITE_ABI,
          functionName: "allowance",
          args: [evmAddress, deploymentConfig.morphoVaultAddress],
        });

        if (currentAllowance < rawAssets) {
          setTxState({
            status: "awaiting_wallet",
            label: "Step 1/2: Confirm exact USDG staking allowance in wallet...",
            txHash: null,
            explorerUrl: null,
            gasUsed: null,
            errorMessage: null,
          });
          const approveHash = await walletClient.writeContract({
            address: deploymentConfig.usdgAddress,
            abi: ERC20_READ_WRITE_ABI,
            functionName: "approve",
            args: [deploymentConfig.morphoVaultAddress, rawAssets],
            account: evmAddress,
            chain: walletClient.chain,
          });
          setTxState({
            status: "submitted",
            label: "Step 1/2: Confirming exact USDG allowance on Robinhood Chain...",
            txHash: approveHash,
            explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, approveHash),
            gasUsed: null,
            errorMessage: null,
          });
          const approveReceipt = await publicClient.waitForTransactionReceipt({
            hash: approveHash,
          });
          totalGas += approveReceipt.gasUsed;
        }

        setTxState({
          status: "awaiting_wallet",
          label: "Step 2/2: Confirm USDG staking deposit into Steakhouse USDG...",
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null,
        });
        const depositHash = await walletClient.writeContract({
          address: deploymentConfig.morphoVaultAddress,
          abi: MORPHO_VAULT_V2_ABI,
          functionName: "deposit",
          args: [rawAssets, evmAddress],
          account: evmAddress,
          chain: walletClient.chain,
        });
        setTxState({
          status: "submitted",
          label: "Step 2/2: Minting yield-bearing steakUSDG shares on Robinhood Chain...",
          txHash: depositHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, depositHash),
          gasUsed: null,
          errorMessage: null,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: depositHash });
        totalGas += receipt.gasUsed;

        setDirectStakeActivities((prev) => [
          {
            id: `${depositHash}-local`,
            blockNumber: receipt.blockNumber,
            txHash: depositHash,
            type: "deposited",
            summary: `Staked ${amountUsdg.toFixed(2)} USDG into Steakhouse USDG ERC-4626 Vault`,
            assetsUsdg: amountUsdg.toFixed(2),
            submitter: evmAddress,
          },
          ...prev.filter((e) => e.txHash !== depositHash),
        ]);

        setTxState({
          status: "confirmed",
          label: `Staked ${amountUsdg.toFixed(2)} USDG into Steakhouse USDG on Robinhood Chain`,
          txHash: depositHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, depositHash),
          gasUsed: totalGas,
          errorMessage: null,
        });

        await Promise.all([refreshOnchainState(), refreshTelemetry()]);
        return depositHash;
      } catch (err) {
        const message = cleanWalletError(err);
        setTxState((prev) => ({
          status: "error",
          label: prev.label,
          txHash: prev.txHash,
          explorerUrl: prev.explorerUrl,
          gasUsed: null,
          errorMessage: message,
        }));
        throw err;
      }
    },
    [
      buildPublicClient,
      buildWalletClient,
      deploymentConfig.chainId,
      deploymentConfig.morphoVaultAddress,
      deploymentConfig.usdgAddress,
      evmAddress,
      refreshOnchainState,
      refreshTelemetry,
      walletOnchainUsdgBalance,
    ]
  );

  const unstakeDirectUsdg = useCallback(
    async (params: {
      amountUsdg: number;
      recipient: Address;
      redeemAll?: boolean;
    }): Promise<Hex> => {
      if (!evmAddress) {
        throw new Error("Connect your EVM wallet first.");
      }
      if (!deploymentConfig.morphoVaultAddress) {
        throw new Error("Steakhouse USDG vault contract is not configured on this network.");
      }
      if (directStakedShares <= 0n || directStakedAssets <= 0n) {
        throw new Error("No active Steakhouse USDG stake found for this wallet.");
      }

      const rawAssets = parseUnits(params.amountUsdg.toFixed(6), 6);
      const isFullRedeem =
        Boolean(params.redeemAll) ||
        rawAssets >= (directStakedAssets > 2n ? directStakedAssets - 2n : directStakedAssets);

      try {
        const publicClient = buildPublicClient();
        const walletClient = await buildWalletClient();

        setTxState({
          status: "awaiting_wallet",
          label: "Confirm USDG withdrawal from Steakhouse USDG in your wallet...",
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null,
        });

        const withdrawHash = isFullRedeem
          ? await walletClient.writeContract({
              address: deploymentConfig.morphoVaultAddress,
              abi: MORPHO_VAULT_V2_ABI,
              functionName: "redeem",
              args: [directStakedShares, params.recipient, evmAddress],
              account: evmAddress,
              chain: walletClient.chain,
            })
          : await walletClient.writeContract({
              address: deploymentConfig.morphoVaultAddress,
              abi: MORPHO_VAULT_V2_ABI,
              functionName: "withdraw",
              args: [rawAssets, params.recipient, evmAddress],
              account: evmAddress,
              chain: walletClient.chain,
            });

        setTxState({
          status: "submitted",
          label: "Redeeming steakUSDG shares and transferring USDG on Robinhood Chain...",
          txHash: withdrawHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, withdrawHash),
          gasUsed: null,
          errorMessage: null,
        });
        const receipt = await publicClient.waitForTransactionReceipt({ hash: withdrawHash });

        setDirectStakeActivities((prev) => [
          {
            id: `${withdrawHash}-local`,
            blockNumber: receipt.blockNumber,
            txHash: withdrawHash,
            type: "withdrawn",
            summary: `Withdrew ${params.amountUsdg.toFixed(2)} USDG from Steakhouse USDG to ${params.recipient.slice(0, 8)}...`,
            assetsUsdg: params.amountUsdg.toFixed(2),
            recipient: params.recipient,
            submitter: evmAddress,
          },
          ...prev.filter((e) => e.txHash !== withdrawHash),
        ]);

        setTxState({
          status: "confirmed",
          label: `Withdrew ${params.amountUsdg.toFixed(2)} USDG to ${params.recipient.slice(0, 8)}...`,
          txHash: withdrawHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, withdrawHash),
          gasUsed: receipt.gasUsed,
          errorMessage: null,
        });

        await Promise.all([refreshOnchainState(), refreshTelemetry()]);
        return withdrawHash;
      } catch (err) {
        const message = cleanWalletError(err);
        setTxState((prev) => ({
          status: "error",
          label: prev.label,
          txHash: prev.txHash,
          explorerUrl: prev.explorerUrl,
          gasUsed: null,
          errorMessage: message,
        }));
        throw err;
      }
    },
    [
      buildPublicClient,
      buildWalletClient,
      deploymentConfig.chainId,
      deploymentConfig.morphoVaultAddress,
      directStakedAssets,
      directStakedShares,
      evmAddress,
      refreshOnchainState,
      refreshTelemetry,
    ]
  );

  const deployOnchainVault = useCallback(async (): Promise<Address> => {
    if (!evmAddress) {
      throw new Error("Connect your EVM wallet before creating a vault.");
    }
    if (!pqKeyPair) {
      throw new Error("Generate or unlock your ML-DSA-44 keypair before creating a vault.");
    }
    if (!backupConfirmed) {
      throw new Error(
        "Complete and verify your encrypted ML-DSA-44 key backup before binding an onchain vault."
      );
    }
    if (!deploymentConfig.factoryAddress) {
      throw new Error(
        "QapitumVaultFactory is not configured on this network yet. Use Direct Steakhouse USDG Staking on /app/deposit or enter the factory address."
      );
    }

    try {
      const publicClient = buildPublicClient();
      const walletClient = await buildWalletClient();
      const preparedBlob = prepareMlDsa44PkBlob(pqKeyPair.publicKey, pqKeyPair.seed);

      setTxState({
        status: "awaiting_wallet",
        label: "Step 1/2: Confirm 20,545-byte NTT pkBlob deployment in wallet...",
        txHash: null,
        explorerUrl: null,
        gasUsed: null,
        errorMessage: null,
      });

      const pkRes = await QapitumVaultClient.deployPkBlob({
        publicClient,
        walletClient,
        factoryAddress: deploymentConfig.factoryAddress,
        preparedBlob,
      });

      setTxState({
        status: "awaiting_wallet",
        label:
          "Step 2/2: Signing ML-DSA-44 vault enrollment locally and deploying CREATE2 QapitumVault...",
        txHash: pkRes.txHash,
        explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, pkRes.txHash),
        gasUsed: pkRes.gasUsed,
        errorMessage: null,
      });

      const userSalt = keccak256(
        stringToHex(`qapitum-vault-v1:${evmAddress.toLowerCase()}:${pqKeyPair.fingerprint}`)
      );
      const vaultRes = await QapitumVaultClient.createVault({
        publicClient,
        walletClient,
        factoryAddress: deploymentConfig.factoryAddress,
        owner: evmAddress,
        pkBlobAddress: pkRes.pkBlobAddress,
        pkBlobCodehash: pkRes.codehash,
        userSalt,
        secretKey: pqKeyPair.secretKey,
      });

      setSelectedVaultAddress(vaultRes.vaultAddress);
      setTxState({
        status: "confirmed",
        label: `Personal QapitumVault deployed at ${vaultRes.vaultAddress.slice(0, 10)}...`,
        txHash: vaultRes.txHash,
        explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, vaultRes.txHash),
        gasUsed: pkRes.gasUsed + vaultRes.gasUsed,
        errorMessage: null,
      });

      await refreshOnchainState();
      return vaultRes.vaultAddress;
    } catch (err) {
      const message = cleanWalletError(err);
      setTxState((prev) => ({
        status: "error",
        label: prev.label,
        txHash: prev.txHash,
        explorerUrl: prev.explorerUrl,
        gasUsed: null,
        errorMessage: message,
      }));
      throw err;
    }
  }, [
    backupConfirmed,
    buildPublicClient,
    buildWalletClient,
    deploymentConfig.chainId,
    deploymentConfig.factoryAddress,
    evmAddress,
    pqKeyPair,
    refreshOnchainState,
  ]);

  const depositOnchainUsdg = useCallback(
    async (amountUsdg: number): Promise<Hex> => {
      if (!evmAddress || !onchainVault) {
        throw new Error("Deploy or select an onchain QapitumVault before depositing.");
      }
      if (!Number.isFinite(amountUsdg) || amountUsdg <= 0) {
        throw new Error("Deposit amount must be greater than zero.");
      }

      const rawAssets = parseUnits(amountUsdg.toFixed(6), 6);

      try {
        const publicClient = buildPublicClient();
        const walletClient = await buildWalletClient();

        setTxState({
          status: "awaiting_wallet",
          label: "Confirm exact USDG approval and QapitumVault deposit in wallet...",
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null,
        });

        const res = await QapitumVaultClient.depositAssets({
          publicClient,
          walletClient,
          vaultAddress: onchainVault.vaultAddress,
          assets: rawAssets,
        });

        setTxState({
          status: "confirmed",
          label: `Deposited ${amountUsdg.toFixed(2)} USDG into Personal QapitumVault`,
          txHash: res.depositTxHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, res.depositTxHash),
          gasUsed: res.totalGasUsed,
          errorMessage: null,
        });
        await refreshOnchainState();
        return res.depositTxHash;
      } catch (err) {
        const message = cleanWalletError(err);
        setTxState((prev) => ({
          status: "error",
          label: prev.label,
          txHash: prev.txHash,
          explorerUrl: prev.explorerUrl,
          gasUsed: null,
          errorMessage: message,
        }));
        throw err;
      }
    },
    [buildPublicClient, buildWalletClient, deploymentConfig.chainId, evmAddress, onchainVault, refreshOnchainState]
  );

  const signAndWithdrawOnchainUsdg = useCallback(
    async (params: {
      amountUsdg: number;
      recipient: Address;
      redeemAll?: boolean;
    }): Promise<{ txHash: Hex; signatureBytes: number }> => {
      if (!evmAddress || !onchainVault) {
        throw new Error("Select an active QapitumVault first.");
      }
      if (!pqKeyPair) {
        throw new Error(
          "Unlock your ML-DSA-44 secret key in PQ Keys & Backup before authorizing a vault exit."
        );
      }

      const keyCheck = await QapitumVaultClient.verifyLocalKeyMatchesVault({
        publicKey: pqKeyPair.publicKey,
        seed: pqKeyPair.seed,
        snapshot: onchainVault,
      });
      if (!keyCheck.matchesVault) {
        throw new Error(keyCheck.reason ?? "Active ML-DSA-44 key does not match this vault.");
      }

      try {
        const publicClient = buildPublicClient();
        const walletClient = await buildWalletClient();

        setTxState({
          status: "awaiting_wallet",
          label:
            "Signing 320-byte canonical authorization with ML-DSA-44 (2,420-byte signature)...",
          txHash: null,
          explorerUrl: null,
          gasUsed: null,
          errorMessage: null,
        });

        if (params.redeemAll) {
          const latestBlock = await publicClient.getBlock();
          const deadline = latestBlock.timestamp + 3600n;
          const minNetOut = (onchainVault.estimatedNetPositionAssets * 9900n) / 10_000n;
          const signed = QapitumVaultClient.signShareRedemption({
            chainId: BigInt(deploymentConfig.chainId),
            vault: onchainVault.vaultAddress,
            strategyAddress: onchainVault.morphoVault,
            protocolFeeBps: onchainVault.feeBps,
            assetAddress: onchainVault.asset,
            shares: onchainVault.currentShares,
            recipient: params.recipient,
            minNetAssetsOut: minNetOut,
            nonce: onchainVault.nonce,
            deadline,
            secretKey: pqKeyPair.secretKey,
          });
          const txHash = await walletClient.writeContract({
            address: onchainVault.vaultAddress,
            abi: QAPITUM_VAULT_ABI,
            functionName: "redeemShares",
            args: [
              {
                amountOrShares: onchainVault.currentShares,
                recipient: params.recipient,
                minNetAssetsOut: minNetOut,
                deadline,
                relayerFeeCap: 0n,
                relayerFee: 0n,
                designatedRelayer: "0x0000000000000000000000000000000000000000",
              },
              signed.signatureHex,
            ],
            account: evmAddress,
            chain: walletClient.chain,
          });
          setTxState({
            status: "submitted",
            label: "Verifying 2,420-byte ML-DSA-44 signature onchain...",
            txHash,
            explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, txHash),
            gasUsed: null,
            errorMessage: null,
          });
          const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
          setTxState({
            status: "confirmed",
            label: "ML-DSA-44 verified full vault redemption settled onchain",
            txHash,
            explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, txHash),
            gasUsed: receipt.gasUsed,
            errorMessage: null,
          });
          await refreshOnchainState();
          return { txHash, signatureBytes: signed.signature.length };
        }

        const requestedAssets = parseUnits(params.amountUsdg.toFixed(6), 6);
        const res = await QapitumVaultClient.executeSignedWithdrawal({
          publicClient,
          walletClient,
          vaultAddress: onchainVault.vaultAddress,
          assets: requestedAssets,
          recipient: params.recipient,
          minNetAssetsOut: 0n,
          secretKey: pqKeyPair.secretKey,
        });
        setTxState({
          status: "confirmed",
          label: "ML-DSA-44 verified withdrawal settled onchain",
          txHash: res.txHash,
          explorerUrl: buildExplorerTxUrl(deploymentConfig.chainId, res.txHash),
          gasUsed: res.gasUsed,
          errorMessage: null,
        });
        await refreshOnchainState();
        return { txHash: res.txHash, signatureBytes: res.signed.signature.length };
      } catch (err) {
        const message = cleanWalletError(err);
        setTxState((prev) => ({
          status: "error",
          label: prev.label,
          txHash: prev.txHash,
          explorerUrl: prev.explorerUrl,
          gasUsed: null,
          errorMessage: message,
        }));
        throw err;
      }
    },
    [
      buildPublicClient,
      buildWalletClient,
      deploymentConfig.chainId,
      evmAddress,
      onchainVault,
      pqKeyPair,
      refreshOnchainState,
    ]
  );

  const saveCustomNetworkDeployment = useCallback(
    (chainId: SupportedQapitumChainId, override: RuntimeDeploymentOverride) => {
      saveRuntimeDeploymentOverride(chainId, override);
      setConfigRevision((r) => r + 1);
    },
    []
  );

  const resetCustomNetworkDeployment = useCallback((chainId: SupportedQapitumChainId) => {
    saveRuntimeDeploymentOverride(chainId, null);
    setConfigRevision((r) => r + 1);
  }, []);

  const value = useMemo<QapitumAppContextValue>(
    () => ({
      activeChainId,
      setPreferredChainId,
      switchToRobinhoodChain,
      deploymentConfig,
      isWalletConnected: Boolean(evmConnected && evmAddress),
      walletAddress: evmAddress ?? null,
      walletChainId: evmChainId ?? null,
      walletMatchesActiveChain,
      availableWallets,
      connectModalOpen,
      setConnectModalOpen,
      connectWithConnector,
      disconnectEvmWallet,
      pqKeyPair,
      activeKeyCodehash,
      backupEnvelope,
      backupConfirmed,
      generateFreshVaultIdentity,
      lockActivePqKey,
      unlockStoredBackup,
      exportEncryptedKeyBackup,
      verifyBackupRestoreCheck,
      importEncryptedKeyBackup,
      clearStoredEncryptedBackup,
      walletOnchainUsdgBalance,
      walletNativeEthBalance,
      directStakedShares,
      directStakedAssets,
      directStakeActivities,
      stakeDirectUsdg,
      unstakeDirectUsdg,
      discoveredVaultAddresses,
      selectedVaultAddress,
      setSelectedVaultAddress,
      onchainVault,
      onchainActivities,
      onchainLoading,
      txState,
      clearTxState,
      refreshOnchainState,
      deployOnchainVault,
      depositOnchainUsdg,
      signAndWithdrawOnchainUsdg,
      saveCustomNetworkDeployment,
      resetCustomNetworkDeployment,
      liveTelemetry,
      telemetryLoading,
      telemetryError,
      refreshTelemetry,
    }),
    [
      activeChainId,
      activeKeyCodehash,
      availableWallets,
      backupConfirmed,
      backupEnvelope,
      clearStoredEncryptedBackup,
      clearTxState,
      connectModalOpen,
      connectWithConnector,
      deployOnchainVault,
      deploymentConfig,
      depositOnchainUsdg,
      directStakeActivities,
      directStakedAssets,
      directStakedShares,
      disconnectEvmWallet,
      discoveredVaultAddresses,
      evmAddress,
      evmChainId,
      evmConnected,
      exportEncryptedKeyBackup,
      generateFreshVaultIdentity,
      importEncryptedKeyBackup,
      liveTelemetry,
      lockActivePqKey,
      onchainActivities,
      onchainLoading,
      onchainVault,
      pqKeyPair,
      refreshOnchainState,
      refreshTelemetry,
      resetCustomNetworkDeployment,
      saveCustomNetworkDeployment,
      selectedVaultAddress,
      setPreferredChainId,
      signAndWithdrawOnchainUsdg,
      stakeDirectUsdg,
      switchToRobinhoodChain,
      telemetryError,
      telemetryLoading,
      txState,
      unlockStoredBackup,
      unstakeDirectUsdg,
      verifyBackupRestoreCheck,
      walletMatchesActiveChain,
      walletNativeEthBalance,
      walletOnchainUsdgBalance,
    ]
  );

  return <QapitumAppContext.Provider value={value}>{children}</QapitumAppContext.Provider>;
}

export function useQapitumApp(): QapitumAppContextValue {
  const ctx = useContext(QapitumAppContext);
  if (!ctx) {
    throw new Error("useQapitumApp must be used inside QapitumAppProvider");
  }
  return ctx;
}
