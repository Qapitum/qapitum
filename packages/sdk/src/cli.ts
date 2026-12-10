#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  formatUnits,
  getAddress,
  http,
  keccak256,
  parseUnits,
  toHex,
  type Address,
  type Hex
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  buildDataContractInitCode,
  createEncryptedBackup,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  restoreEncryptedBackup,
  zeroizeBytes,
  type Argon2Profile,
  type EncryptedRecoveryBackupV1
} from "@qapitum/crypto";
import { ROBINHOOD_MAINNET_CONTRACTS } from "@qapitum/config";
import { QapitumVaultClient } from "./vault-client.js";
import { ERC20_READ_WRITE_ABI, MORPHO_VAULT_V2_ABI, TESTNET_USDG_ABI } from "./abis.js";

function parseFlags(argv: string[]): { command: string; flags: Record<string, string> } {
  const command = argv[0] ?? "help";
  const flags: Record<string, string> = {};
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = "true";
      }
    }
  }
  return { command, flags };
}

function requireFlag(flags: Record<string, string>, name: string, envFallback?: string): string {
  const val = flags[name] ?? (envFallback ? process.env[envFallback] : undefined);
  if (!val) {
    throw new Error(
      `Missing required flag --${name}${envFallback ? ` (or env ${envFallback})` : ""}`
    );
  }
  return val;
}

async function makeClients(rpcUrl: string, privateKeyHex?: string) {
  const probeClient = createPublicClient({ transport: http(rpcUrl) });
  const chainId = await probeClient.getChainId();
  const chain = defineChain({
    id: chainId,
    name: `EVM Chain ${chainId}`,
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } }
  });
  const publicClient = createPublicClient({ chain, transport: http(rpcUrl) });
  const walletClient = privateKeyHex
    ? createWalletClient({
        account: privateKeyToAccount(privateKeyHex as Hex),
        chain,
        transport: http(rpcUrl)
      })
    : null;
  return { chain, chainId, publicClient, walletClient };
}

function printHelp(): void {
  console.log(`Qapitum Standalone Post-Quantum Vault CLI (zero website or Supabase dependency)

Commands:
  keygen         --out <backup.json> [--passphrase <str>] [--profile interactive|production|test]
  verify-backup  --backup <backup.json> [--passphrase <str>] [--vault <0x...> --rpc <url>]
  status         --vault <0x...> --rpc <url>
  discover       --factory <0x...> --owner <0x...> --rpc <url>
  create-vault   --factory <0x...> --backup <backup.json> --rpc <url> --private-key <0x...> [--owner <0x...>] [--salt <0x...>]
  deposit        --vault <0x...> --amount <usdg> --rpc <url> --private-key <0x...>
  sign-exit      --vault <0x...> --amount <usdg> --recipient <0x...> --backup <backup.json> --rpc <url> [--min-out <usdg>] [--out <exit.json>]
  withdraw       --vault <0x...> --amount <usdg> --recipient <0x...> --backup <backup.json> --rpc <url> --private-key <0x...> [--min-out <usdg>]
  mint-test-usdg --token <0x...> --to <0x...> --amount <usdg> --rpc <url> --private-key <0x...>
  deploy-local   --rpc <url> --private-key <0x...> [--out <deployment.json>]
`);
}

export async function runQapitumCli(argv: string[]): Promise<Record<string, unknown>> {
  const { command, flags } = parseFlags(argv);

  if (command === "help" || command === "--help" || command === "-h") {
    printHelp();
    return { command: "help" };
  }

  if (command === "keygen") {
    const outFile = requireFlag(flags, "out");
    const passphrase = requireFlag(flags, "passphrase", "QAPITUM_BACKUP_PASSPHRASE");
    const profile = (flags["profile"] ?? "interactive") as Argon2Profile;

    const kp = generatePqKeyPair("ML-DSA-44");
    const prepared = prepareMlDsa44PkBlob(kp.publicKey, kp.seed);
    const backup = await createEncryptedBackup(kp, passphrase, profile);

    // Mandatory immediate local restore verification before reporting success
    const restored = await restoreEncryptedBackup(backup, passphrase);
    const ok = restored.fingerprint.toLowerCase() === kp.fingerprint.toLowerCase();
    zeroizeBytes(kp.secretKey);
    zeroizeBytes(kp.seed);
    zeroizeBytes(restored.secretKey);
    zeroizeBytes(restored.seed);

    if (!ok) {
      throw new Error("Encrypted backup restore verification check failed");
    }

    fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
    fs.writeFileSync(outFile, JSON.stringify(backup, null, 2), { mode: 0o600 });

    const summary = {
      command: "keygen",
      backupPath: path.resolve(outFile),
      algorithm: backup.algorithm,
      publicKeyFingerprint: backup.fingerprint,
      pkBlobCodehash: prepared.codehash,
      restoreVerified: true
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "verify-backup") {
    const backupPath = requireFlag(flags, "backup");
    const passphrase = requireFlag(flags, "passphrase", "QAPITUM_BACKUP_PASSPHRASE");
    const envelope = JSON.parse(fs.readFileSync(backupPath, "utf8")) as EncryptedRecoveryBackupV1;
    const restored = await restoreEncryptedBackup(envelope, passphrase);
    const prepared = prepareMlDsa44PkBlob(restored.publicKey, restored.seed);

    let vaultMatch: boolean | null = null;
    if (flags["vault"] && flags["rpc"]) {
      const { publicClient } = await makeClients(flags["rpc"]);
      const snapshot = await QapitumVaultClient.readVaultOnchain(
        publicClient,
        getAddress(flags["vault"])
      );
      const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
        publicKey: restored.publicKey,
        seed: restored.seed,
        snapshot,
        publicClient
      });
      if (!check.matchesVault) {
        zeroizeBytes(restored.secretKey);
        zeroizeBytes(restored.seed);
        throw new Error(check.reason ?? "Key does not control target vault");
      }
      vaultMatch = true;
    }

    zeroizeBytes(restored.secretKey);
    zeroizeBytes(restored.seed);

    const summary = {
      command: "verify-backup",
      valid: true,
      publicKeyFingerprint: envelope.fingerprint,
      pkBlobCodehash: prepared.codehash,
      vaultBindingVerified: vaultMatch
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "status") {
    const vaultAddress = getAddress(requireFlag(flags, "vault"));
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const { chainId, publicClient } = await makeClients(rpcUrl);
    const snap = await QapitumVaultClient.readVaultOnchain(publicClient, vaultAddress);
    const summary = {
      command: "status",
      chainId,
      vaultAddress: snap.vaultAddress,
      owner: snap.owner,
      asset: snap.asset,
      strategyVault: snap.morphoVault,
      pkBlob: snap.pkBlob,
      pkBlobCodehash: snap.pkBlobCodehash,
      nonce: snap.nonce.toString(),
      feeBps: snap.feeBps,
      grossPositionUsdg: formatUnits(snap.grossPositionAssets, 6),
      idleVaultUsdg: formatUnits(snap.idleVaultAssets, 6),
      costBasisUsdg: formatUnits(snap.costBasisAssets, 6),
      unrealizedGainUsdg: formatUnits(snap.unrealizedGainAssets, 6),
      lossCarryforwardUsdg: formatUnits(snap.lossCarryforwardAssets, 6),
      estimatedNetPositionUsdg: formatUnits(snap.estimatedNetPositionAssets, 6)
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "discover") {
    const ownerAddress = getAddress(requireFlag(flags, "owner"));
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const { chainId, publicClient } = await makeClients(rpcUrl);
    const factoryRaw =
      flags["factory"] ??
      process.env["QAPITUM_FACTORY_ADDRESS"] ??
      (chainId === 4663 ? ROBINHOOD_MAINNET_CONTRACTS.vaultFactory : undefined);
    if (!factoryRaw) {
      throw new Error("Missing required flag --factory (or env QAPITUM_FACTORY_ADDRESS)");
    }
    const factoryAddress = getAddress(factoryRaw);
    const vaults = await QapitumVaultClient.discoverVaultsByOwner(
      publicClient,
      factoryAddress,
      ownerAddress
    );
    const summary = { command: "discover", chainId, owner: ownerAddress, vaults };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "create-vault") {
    const backupPath = requireFlag(flags, "backup");
    const passphrase = requireFlag(flags, "passphrase", "QAPITUM_BACKUP_PASSPHRASE");
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const pk = requireFlag(flags, "private-key", "QAPITUM_SUBMITTER_PRIVATE_KEY");

    const { chainId, publicClient, walletClient } = await makeClients(rpcUrl, pk);
    if (!walletClient) throw new Error("Wallet client initialization failed");
    const factoryRaw =
      flags["factory"] ??
      process.env["QAPITUM_FACTORY_ADDRESS"] ??
      (chainId === 4663 ? ROBINHOOD_MAINNET_CONTRACTS.vaultFactory : undefined);
    if (!factoryRaw) {
      throw new Error("Missing required flag --factory (or env QAPITUM_FACTORY_ADDRESS)");
    }
    const factoryAddress = getAddress(factoryRaw);

    const envelope = JSON.parse(fs.readFileSync(backupPath, "utf8")) as EncryptedRecoveryBackupV1;
    const restored = await restoreEncryptedBackup(envelope, passphrase);
    try {
      const prepared = prepareMlDsa44PkBlob(restored.publicKey, restored.seed);
      const owner = flags["owner"]
        ? getAddress(flags["owner"])
        : walletClient.account.address;
      const userSalt = (flags["salt"] as Hex | undefined) ?? keccak256(toHex(`qapitum-cli:${owner}:${prepared.codehash}`));

      const blobRes = await QapitumVaultClient.deployPkBlob({
        publicClient,
        walletClient,
        factoryAddress,
        preparedBlob: prepared
      });

      const vaultRes = await QapitumVaultClient.createVault({
        publicClient,
        walletClient,
        factoryAddress,
        owner,
        pkBlobAddress: blobRes.pkBlobAddress,
        pkBlobCodehash: blobRes.codehash,
        userSalt,
        secretKey: restored.secretKey
      });

      const summary = {
        command: "create-vault",
        chainId,
        owner,
        vaultAddress: vaultRes.vaultAddress,
        pkBlobAddress: blobRes.pkBlobAddress,
        pkBlobCodehash: blobRes.codehash,
        deployPkBlobTxHash: blobRes.txHash,
        createVaultTxHash: vaultRes.txHash,
        totalGasUsed: (blobRes.gasUsed + vaultRes.gasUsed).toString()
      };
      console.log(JSON.stringify(summary, null, 2));
      return summary;
    } finally {
      zeroizeBytes(restored.secretKey);
      zeroizeBytes(restored.seed);
    }
  }

  if (command === "deposit") {
    const vaultAddress = getAddress(requireFlag(flags, "vault"));
    const amountUsdg = requireFlag(flags, "amount");
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const pk = requireFlag(flags, "private-key", "QAPITUM_SUBMITTER_PRIVATE_KEY");

    const { chainId, publicClient, walletClient } = await makeClients(rpcUrl, pk);
    if (!walletClient) throw new Error("Wallet client initialization failed");

    const assets = parseUnits(amountUsdg, 6);
    const res = await QapitumVaultClient.depositAssets({
      publicClient,
      walletClient,
      vaultAddress,
      assets
    });

    const summary = {
      command: "deposit",
      chainId,
      vaultAddress,
      depositedUsdg: amountUsdg,
      approveTxHash: res.approveTxHash,
      depositTxHash: res.depositTxHash,
      sharesMinted: res.sharesMinted.toString(),
      totalGasUsed: res.totalGasUsed.toString()
    };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "sign-exit") {
    const vaultAddress = getAddress(requireFlag(flags, "vault"));
    const amountUsdg = requireFlag(flags, "amount");
    const recipient = getAddress(requireFlag(flags, "recipient"));
    const backupPath = requireFlag(flags, "backup");
    const passphrase = requireFlag(flags, "passphrase", "QAPITUM_BACKUP_PASSPHRASE");
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");

    const { chainId, publicClient } = await makeClients(rpcUrl);
    const snap = await QapitumVaultClient.readVaultOnchain(publicClient, vaultAddress);
    const envelope = JSON.parse(fs.readFileSync(backupPath, "utf8")) as EncryptedRecoveryBackupV1;
    const restored = await restoreEncryptedBackup(envelope, passphrase);

    try {
      const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
        publicKey: restored.publicKey,
        seed: restored.seed,
        snapshot: snap,
        publicClient
      });
      if (!check.matchesVault) {
        throw new Error(check.reason ?? "Backup key does not match target vault");
      }

      const assets = parseUnits(amountUsdg, 6);
      const minOut = flags["min-out"] ? parseUnits(flags["min-out"], 6) : (assets * 9900n) / 10000n;
      const latestBlock = await publicClient.getBlock();
      const deadline = latestBlock.timestamp + 3600n;

      const signed = QapitumVaultClient.signWithdrawal({
        chainId: BigInt(chainId),
        vault: snap.vaultAddress,
        strategyAddress: snap.morphoVault,
        protocolFeeBps: snap.feeBps,
        assetAddress: snap.asset,
        assets,
        recipient,
        minNetAssetsOut: minOut,
        nonce: snap.nonce,
        deadline,
        secretKey: restored.secretKey
      });

      const bundle = {
        command: "sign-exit",
        chainId,
        vaultAddress: snap.vaultAddress,
        strategyAddress: snap.morphoVault,
        protocolFeeBps: snap.feeBps,
        auth: {
          amountOrShares: assets.toString(),
          recipient,
          minNetAssetsOut: minOut.toString(),
          deadline: deadline.toString(),
          relayerFeeCap: "0",
          relayerFee: "0",
          designatedRelayer: "0x0000000000000000000000000000000000000000"
        },
        nonce: snap.nonce.toString(),
        canonicalMessageHex: signed.messageHex,
        pqSignatureHex: signed.signatureHex
      };

      if (flags["out"]) {
        fs.writeFileSync(flags["out"], JSON.stringify(bundle, null, 2));
      }
      console.log(JSON.stringify(bundle, null, 2));
      return bundle;
    } finally {
      zeroizeBytes(restored.secretKey);
      zeroizeBytes(restored.seed);
    }
  }

  if (command === "withdraw") {
    const vaultAddress = getAddress(requireFlag(flags, "vault"));
    const amountUsdg = requireFlag(flags, "amount");
    const recipient = getAddress(requireFlag(flags, "recipient"));
    const backupPath = requireFlag(flags, "backup");
    const passphrase = requireFlag(flags, "passphrase", "QAPITUM_BACKUP_PASSPHRASE");
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const pk = requireFlag(flags, "private-key", "QAPITUM_SUBMITTER_PRIVATE_KEY");

    const { chainId, publicClient, walletClient } = await makeClients(rpcUrl, pk);
    if (!walletClient) throw new Error("Wallet client initialization failed");

    const snap = await QapitumVaultClient.readVaultOnchain(publicClient, vaultAddress);
    const envelope = JSON.parse(fs.readFileSync(backupPath, "utf8")) as EncryptedRecoveryBackupV1;
    const restored = await restoreEncryptedBackup(envelope, passphrase);

    try {
      const check = await QapitumVaultClient.verifyLocalKeyMatchesVault({
        publicKey: restored.publicKey,
        seed: restored.seed,
        snapshot: snap,
        publicClient
      });
      if (!check.matchesVault) {
        throw new Error(check.reason ?? "Restored key does not match target vault");
      }

      const assets = parseUnits(amountUsdg, 6);
      const minOut = flags["min-out"] ? parseUnits(flags["min-out"], 6) : (assets * 9900n) / 10000n;

      const res = await QapitumVaultClient.executeSignedWithdrawal({
        publicClient,
        walletClient,
        vaultAddress,
        assets,
        recipient,
        minNetAssetsOut: minOut,
        secretKey: restored.secretKey
      });

      const summary = {
        command: "withdraw",
        chainId,
        vaultAddress,
        submitterPayer: walletClient.account.address,
        recipient,
        txHash: res.txHash,
        netAssetsReceivedUsdg: formatUnits(res.netAssetsOut, 6),
        protocolFeePaidUsdg: formatUnits(res.protocolFeePaid, 6),
        gasUsed: res.gasUsed.toString()
      };
      console.log(JSON.stringify(summary, null, 2));
      return summary;
    } finally {
      zeroizeBytes(restored.secretKey);
      zeroizeBytes(restored.seed);
    }
  }

  if (command === "mint-test-usdg") {
    const token = getAddress(requireFlag(flags, "token"));
    const to = getAddress(requireFlag(flags, "to"));
    const amount = requireFlag(flags, "amount");
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const pk = requireFlag(flags, "private-key", "QAPITUM_SUBMITTER_PRIVATE_KEY");

    const { chainId, publicClient, walletClient } = await makeClients(rpcUrl, pk);
    if (chainId === 4663) throw new Error("Refusing test mint on mainnet");
    if (!walletClient) throw new Error("Wallet client initialization failed");

    const txHash = await walletClient.writeContract({
      address: token,
      abi: TESTNET_USDG_ABI,
      functionName: "mint",
      args: [to, parseUnits(amount, 6)]
    });
    await publicClient.waitForTransactionReceipt({ hash: txHash });
    const summary = { command: "mint-test-usdg", chainId, token, to, amount, txHash };
    console.log(JSON.stringify(summary, null, 2));
    return summary;
  }

  if (command === "deploy-local") {
    const rpcUrl = requireFlag(flags, "rpc", "QAPITUM_RPC_URL");
    const pk = requireFlag(flags, "private-key", "DEPLOYER_PRIVATE_KEY");
    const { chainId, publicClient, walletClient } = await makeClients(rpcUrl, pk);
    if (chainId === 4663) {
      throw new Error("Mainnet deployment is hard-gated off");
    }
    if (!walletClient) throw new Error("Wallet client initialization failed");

    const here = path.dirname(fileURLToPath(import.meta.url));
    const repoRoot = path.resolve(here, "../../..");
    const loadArt = (file: string, name: string) => {
      const p = path.join(repoRoot, "contracts", "out", file, `${name}.json`);
      const j = JSON.parse(fs.readFileSync(p, "utf8"));
      return { abi: j.abi, bytecode: j.bytecode.object as Hex };
    };

    const f1600HexRaw = fs
      .readFileSync(path.join(repoRoot, "contracts", "helpers", "f1600_170.hex"), "utf8")
      .replace(/\s+/g, "");
    const f1600InitHex = buildDataContractInitCode(
      new Uint8Array(Buffer.from(f1600HexRaw, "hex"))
    );
    const f1600Tx = await walletClient.sendTransaction({ data: f1600InitHex });
    const f1600Receipt = await publicClient.waitForTransactionReceipt({ hash: f1600Tx });
    const f1600Helper = f1600Receipt.contractAddress!;

    const deploy = async (file: string, name: string, args: unknown[] = []) => {
      const art = loadArt(file, name);
      const hash = await walletClient.deployContract({
        abi: art.abi,
        bytecode: art.bytecode,
        args
      });
      const r = await publicClient.waitForTransactionReceipt({ hash });
      return r.contractAddress!;
    };

    const mldsa44Verifier = await deploy("MLDSA44Verifier.sol", "MLDSA44Verifier", [f1600Helper]);
    const verifierAdapter = await deploy("PQVerifierAdapter.sol", "PQVerifierAdapter", [
      mldsa44Verifier,
      f1600Helper
    ]);
    const asset = await deploy("TestnetUSDG.sol", "TestnetUSDG");
    const morphoVault = await deploy("TestnetMorphoVaultV2.sol", "TestnetMorphoVaultV2", [
      asset,
      true
    ]);
    const morphoAdapter = await deploy("MorphoAdapter.sol", "MorphoAdapter", [asset, morphoVault]);
    // Protocol fees disabled by default (0 bps) per v2 Section 3 & 6
    const vaultFactory = await deploy("QapitumVaultFactory.sol", "QapitumVaultFactory", [
      verifierAdapter,
      morphoAdapter,
      "0x0000000000000000000000000000000000000000",
      0
    ]);

    // Seed 1,000,000 tUSDG liquidity into TestnetMorphoVaultV2
    const seedAmount = 1_000_000_000_000n;
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: asset,
        abi: TESTNET_USDG_ABI,
        functionName: "mint",
        args: [walletClient.account.address, seedAmount]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: asset,
        abi: ERC20_READ_WRITE_ABI,
        functionName: "approve",
        args: [morphoVault, seedAmount]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: morphoVault,
        abi: loadArt("TestnetMorphoVaultV2.sol", "TestnetMorphoVaultV2").abi,
        functionName: "deposit",
        args: [seedAmount, walletClient.account.address]
      })
    });

    const deployment = {
      command: "deploy-local",
      chainId,
      rpcUrl,
      contracts: {
        f1600Helper,
        mldsa44Verifier,
        verifierAdapter,
        asset,
        morphoVault,
        morphoAdapter,
        vaultFactory
      },
      defaultFeeBps: 0
    };
    if (flags["out"]) {
      fs.mkdirSync(path.dirname(path.resolve(flags["out"])), { recursive: true });
      fs.writeFileSync(flags["out"], JSON.stringify(deployment, null, 2));
    }
    console.log(JSON.stringify(deployment, null, 2));
    return deployment;
  }

  throw new Error(`Unknown CLI command: ${command}. Run with --help for usage.`);
}

const isDirectEntry =
  typeof process !== "undefined" &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectEntry) {
  runQapitumCli(process.argv.slice(2)).catch((err) => {
    console.error("Qapitum CLI error:", err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
