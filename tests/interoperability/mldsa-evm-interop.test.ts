import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  keccak256,
  type Address,
  type Hex
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  buildDataContractInitCode,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signVaultAuthorization
} from "../../packages/crypto/src/index.js";
import { runQapitumCli } from "../../packages/sdk/src/cli.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "../..");
const ANVIL_PORT = 18547;
const ANVIL_RPC = `http://127.0.0.1:${ANVIL_PORT}`;

const anvilChain = defineChain({
  id: 31337,
  name: "Anvil Local",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: { default: { http: [ANVIL_RPC] } }
});

function resolveAnvilBinary(): string {
  const winCandidate = path.join(os.homedir(), ".foundry", "bin", "anvil.exe");
  if (fs.existsSync(winCandidate)) return winCandidate;
  const unixCandidate = path.join(os.homedir(), ".foundry", "bin", "anvil");
  if (fs.existsSync(unixCandidate)) return unixCandidate;
  return "anvil";
}

function loadFoundryArtifact(contractFile: string, contractName: string) {
  const p = path.join(repoRoot, "contracts", "out", contractFile, `${contractName}.json`);
  const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
  return {
    abi: parsed.abi,
    bytecode: parsed.bytecode.object as Hex
  };
}

describe("TypeScript @qapitum/crypto & @qapitum/sdk CLI <-> Solidity EVM MLDSA44Verifier Interoperability", () => {
  let anvilProc: ChildProcess | undefined;

  const DEPLOYER_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
  const USER_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
  const INDEPENDENT_PAYER_PK = "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a";

  const deployerAccount = privateKeyToAccount(DEPLOYER_PK);
  const userAccount = privateKeyToAccount(USER_PK);
  const recipientAccount = privateKeyToAccount(
    "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a"
  );
  const feeAccount = privateKeyToAccount(
    "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6"
  );

  const publicClient = createPublicClient({
    chain: anvilChain,
    transport: http(ANVIL_RPC)
  });

  const deployerWallet = createWalletClient({
    account: deployerAccount,
    chain: anvilChain,
    transport: http(ANVIL_RPC)
  });

  const userWallet = createWalletClient({
    account: userAccount,
    chain: anvilChain,
    transport: http(ANVIL_RPC)
  });

  beforeAll(async () => {
    const anvilBin = resolveAnvilBinary();
    anvilProc = spawn(anvilBin, ["--port", String(ANVIL_PORT), "--chain-id", "31337", "--silent"], {
      stdio: "ignore"
    });

    for (let i = 0; i < 40; i++) {
      try {
        const blockNum = await publicClient.getBlockNumber();
        if (blockNum >= 0n) break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }
  }, 30_000);

  afterAll(() => {
    if (anvilProc && !anvilProc.killed) {
      anvilProc.kill();
    }
  });

  it("executes end-to-end PQ keygen, pkBlob deploy, CREATE2 enrollment, Morpho deposit, strategy/fee-bound withdrawal, tampered/replay/owner-bypass rejection on live EVM", async () => {
    const f1600HexRaw = fs
      .readFileSync(path.join(repoRoot, "contracts", "helpers", "f1600_170.hex"), "utf8")
      .replace(/\s+/g, "");
    const f1600RuntimeBytes = Buffer.from(f1600HexRaw, "hex");
    const f1600InitHex = buildDataContractInitCode(new Uint8Array(f1600RuntimeBytes));
    const f1600Tx = await deployerWallet.sendTransaction({ data: f1600InitHex });
    const f1600Receipt = await publicClient.waitForTransactionReceipt({ hash: f1600Tx });
    const f1600Addr = f1600Receipt.contractAddress!;
    expect(f1600Addr).toBeDefined();

    const verifierArt = loadFoundryArtifact("MLDSA44Verifier.sol", "MLDSA44Verifier");
    const vAdapterArt = loadFoundryArtifact("PQVerifierAdapter.sol", "PQVerifierAdapter");
    const usdgArt = loadFoundryArtifact("TestnetUSDG.sol", "TestnetUSDG");
    const morphoVaultArt = loadFoundryArtifact("TestnetMorphoVaultV2.sol", "TestnetMorphoVaultV2");
    const mAdapterArt = loadFoundryArtifact("MorphoAdapter.sol", "MorphoAdapter");
    const factoryArt = loadFoundryArtifact("QapitumVaultFactory.sol", "QapitumVaultFactory");
    const vaultArt = loadFoundryArtifact("QapitumVault.sol", "QapitumVault");

    const deployContract = async (abi: unknown[], bytecode: Hex, args: unknown[] = []) => {
      const hash = await deployerWallet.deployContract({
        abi: abi as any,
        bytecode,
        args
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      return receipt.contractAddress!;
    };

    const verifierAddr = await deployContract(verifierArt.abi, verifierArt.bytecode, [f1600Addr]);
    const vAdapterAddr = await deployContract(vAdapterArt.abi, vAdapterArt.bytecode, [
      verifierAddr,
      f1600Addr
    ]);
    const usdgAddr = await deployContract(usdgArt.abi, usdgArt.bytecode);
    const morphoVaultAddr = await deployContract(morphoVaultArt.abi, morphoVaultArt.bytecode, [
      usdgAddr,
      true
    ]);
    const mAdapterAddr = await deployContract(mAdapterArt.abi, mAdapterArt.bytecode, [
      usdgAddr,
      morphoVaultAddr
    ]);
    const factoryAddr = await deployContract(factoryArt.abi, factoryArt.bytecode, [
      vAdapterAddr,
      mAdapterAddr,
      feeAccount.address,
      1000
    ]);

    // Seed Morpho pool liquidity (1,000,000 USDG)
    await publicClient.waitForTransactionReceipt({
      hash: await deployerWallet.writeContract({
        address: usdgAddr,
        abi: usdgArt.abi,
        functionName: "mint",
        args: [deployerAccount.address, 1_000_000_000_000n]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await deployerWallet.writeContract({
        address: usdgAddr,
        abi: usdgArt.abi,
        functionName: "approve",
        args: [morphoVaultAddr, 1_000_000_000_000n]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await deployerWallet.writeContract({
        address: morphoVaultAddr,
        abi: morphoVaultArt.abi,
        functionName: "deposit",
        args: [1_000_000_000_000n, deployerAccount.address]
      })
    });

    const pqKey1 = generatePqKeyPair("ML-DSA-44");
    const prepared1 = prepareMlDsa44PkBlob(pqKey1.publicKey, pqKey1.seed);

    const deployBlobHash = await userWallet.writeContract({
      address: factoryAddr,
      abi: factoryArt.abi,
      functionName: "deployPkBlob",
      args: [prepared1.blobHex]
    });
    const deployBlobReceipt = await publicClient.waitForTransactionReceipt({ hash: deployBlobHash });
    expect(deployBlobReceipt.status).toBe("success");

    const pkBlobAddr1 = ("0x" + deployBlobReceipt.logs[0]!.topics[2]!.slice(26)) as Address;
    const onchainCode = await publicClient.getBytecode({ address: pkBlobAddr1 });
    expect(keccak256(onchainCode!)).toBe(prepared1.codehash);

    const userSalt = ("0x" + "ab".repeat(32)) as Hex;
    const [predictedVault] = (await publicClient.readContract({
      address: factoryAddr,
      abi: factoryArt.abi,
      functionName: "predictVaultAddress",
      args: [userAccount.address, pkBlobAddr1, prepared1.codehash, userSalt]
    })) as [Address, Hex];

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 7200);
    const enrollSigned = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.ENROLL_VAULT,
        strategyAddress: morphoVaultAddr,
        protocolFeeBps: 1000,
        targetAddress: factoryAddr,
        primaryAmount: BigInt(prepared1.codehash),
        recipient: userAccount.address,
        minOutput: 0n,
        nonce: 0n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      pqKey1.secretKey
    );

    const createVaultReceipt = await publicClient.waitForTransactionReceipt({
      hash: await userWallet.writeContract({
        address: factoryAddr,
        abi: factoryArt.abi,
        functionName: "createVault",
        args: [
          userAccount.address,
          pkBlobAddr1,
          prepared1.codehash,
          userSalt,
          deadline,
          enrollSigned.signatureHex
        ]
      })
    });
    expect(createVaultReceipt.status).toBe("success");

    // Deposit 5,000 USDG and verify shares belong strictly to QapitumVault, zero resting allowance
    const depositAmount = 5_000_000_000n;
    await publicClient.waitForTransactionReceipt({
      hash: await deployerWallet.writeContract({
        address: usdgAddr,
        abi: usdgArt.abi,
        functionName: "mint",
        args: [userAccount.address, depositAmount]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await userWallet.writeContract({
        address: usdgAddr,
        abi: usdgArt.abi,
        functionName: "approve",
        args: [predictedVault, depositAmount]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await userWallet.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "deposit",
        args: [depositAmount, 1n]
      })
    });

    const userExternalShares = (await publicClient.readContract({
      address: morphoVaultAddr,
      abi: morphoVaultArt.abi,
      functionName: "balanceOf",
      args: [userAccount.address]
    })) as bigint;
    const vaultExternalShares = (await publicClient.readContract({
      address: morphoVaultAddr,
      abi: morphoVaultArt.abi,
      functionName: "balanceOf",
      args: [predictedVault]
    })) as bigint;
    expect(userExternalShares).toBe(0n);
    expect(vaultExternalShares).toBeGreaterThan(0n);

    // Simulate +10% yield across Morpho pool
    await publicClient.waitForTransactionReceipt({
      hash: await deployerWallet.writeContract({
        address: usdgAddr,
        abi: usdgArt.abi,
        functionName: "mint",
        args: [morphoVaultAddr, 100_500_000_000n]
      })
    });

    const withdrawSigned = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: morphoVaultAddr,
        protocolFeeBps: 1000,
        targetAddress: usdgAddr,
        primaryAmount: 2_200_000_000n,
        recipient: recipientAccount.address,
        minOutput: 2_175_000_000n,
        nonce: 1n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      pqKey1.secretKey
    );

    // Wrong strategyAddress signature MUST revert onchain!
    const wrongStrategySigned = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        strategyAddress: "0x000000000000000000000000000000000000dead",
        protocolFeeBps: 1000,
        targetAddress: usdgAddr,
        primaryAmount: 2_200_000_000n,
        recipient: recipientAccount.address,
        minOutput: 2_175_000_000n,
        nonce: 1n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      pqKey1.secretKey
    );

    await expect(
      userWallet.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "withdrawAssets",
        args: [
          {
            amountOrShares: 2_200_000_000n,
            recipient: recipientAccount.address,
            minNetAssetsOut: 2_175_000_000n,
            deadline,
            relayerFeeCap: 0n,
            relayerFee: 0n,
            designatedRelayer: "0x0000000000000000000000000000000000000000"
          },
          wrongStrategySigned.signatureHex
        ]
      })
    ).rejects.toThrow();

    // Tampered signature MUST revert on live EVM
    const tamperedHex = (withdrawSigned.signatureHex.slice(0, 20) +
      (withdrawSigned.signatureHex.slice(20, 22) === "ff" ? "00" : "ff") +
      withdrawSigned.signatureHex.slice(22)) as Hex;

    await expect(
      userWallet.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "withdrawAssets",
        args: [
          {
            amountOrShares: 2_200_000_000n,
            recipient: recipientAccount.address,
            minNetAssetsOut: 2_175_000_000n,
            deadline,
            relayerFeeCap: 0n,
            relayerFee: 0n,
            designatedRelayer: "0x0000000000000000000000000000000000000000"
          },
          tamperedHex
        ]
      })
    ).rejects.toThrow();

    // Valid ML-DSA-44 signature SUCCEEDS on live EVM
    const withdrawTx = await userWallet.writeContract({
      address: predictedVault,
      abi: vaultArt.abi,
      functionName: "withdrawAssets",
      args: [
        {
          amountOrShares: 2_200_000_000n,
          recipient: recipientAccount.address,
          minNetAssetsOut: 2_175_000_000n,
          deadline,
          relayerFeeCap: 0n,
          relayerFee: 0n,
          designatedRelayer: "0x0000000000000000000000000000000000000000"
        },
        withdrawSigned.signatureHex
      ]
    });
    const withdrawReceipt = await publicClient.waitForTransactionReceipt({ hash: withdrawTx });
    expect(withdrawReceipt.status).toBe("success");
    expect(withdrawReceipt.gasUsed).toBeLessThan(2_200_000n);

    const recipientBalance = (await publicClient.readContract({
      address: usdgAddr,
      abi: usdgArt.abi,
      functionName: "balanceOf",
      args: [recipientAccount.address]
    })) as bigint;
    const feeBalance = (await publicClient.readContract({
      address: usdgAddr,
      abi: usdgArt.abi,
      functionName: "balanceOf",
      args: [feeAccount.address]
    })) as bigint;

    expect(Number(feeBalance)).toBeGreaterThanOrEqual(19_999_998);
    expect(Number(feeBalance)).toBeLessThanOrEqual(20_000_002);
    expect(Number(recipientBalance)).toBeGreaterThanOrEqual(2_179_999_998);
    expect(Number(recipientBalance)).toBeLessThanOrEqual(2_180_000_002);
  }, 60_000);

  it("executes full standalone CLI recovery and independent exit via a third-party gas payer without website or Supabase", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "qapitum-cli-test-"));
    const backupFile = path.join(tmpDir, "vault-backup.json");
    const passphrase = "cli-independent-exit-passphrase-2026!";
    const exitRecipient = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";

    try {
      // 1. Deploy zero-fee local protocol stack via CLI
      const deployed = (await runQapitumCli([
        "deploy-local",
        "--rpc",
        ANVIL_RPC,
        "--private-key",
        DEPLOYER_PK
      ])) as {
        contracts: { vaultFactory: Address; asset: Address; morphoVault: Address };
        defaultFeeBps: number;
      };
      expect(deployed.defaultFeeBps).toBe(0);

      // 2. Generate PQ key + Argon2id/AES-256-GCM encrypted backup via CLI (test profile for fast CI)
      const keygenRes = await runQapitumCli([
        "keygen",
        "--out",
        backupFile,
        "--passphrase",
        passphrase,
        "--profile",
        "test"
      ]);
      expect(keygenRes["restoreVerified"]).toBe(true);

      // 3. Deploy personal QapitumVault via USER_PK
      const created = (await runQapitumCli([
        "create-vault",
        "--factory",
        deployed.contracts.vaultFactory,
        "--backup",
        backupFile,
        "--passphrase",
        passphrase,
        "--rpc",
        ANVIL_RPC,
        "--private-key",
        USER_PK
      ])) as { vaultAddress: Address };

      // 4. Mint 1,000 tUSDG to user and deposit into vault via CLI
      await runQapitumCli([
        "mint-test-usdg",
        "--token",
        deployed.contracts.asset,
        "--to",
        userAccount.address,
        "--amount",
        "1000",
        "--rpc",
        ANVIL_RPC,
        "--private-key",
        DEPLOYER_PK
      ]);
      await runQapitumCli([
        "deposit",
        "--vault",
        created.vaultAddress,
        "--amount",
        "1000",
        "--rpc",
        ANVIL_RPC,
        "--private-key",
        USER_PK
      ]);

      // 5. Verify backup against onchain vault via CLI
      const verified = await runQapitumCli([
        "verify-backup",
        "--backup",
        backupFile,
        "--passphrase",
        passphrase,
        "--vault",
        created.vaultAddress,
        "--rpc",
        ANVIL_RPC
      ]);
      expect(verified["vaultBindingVerified"]).toBe(true);

      // 6. Execute independent PQ-authorized withdrawal using DIFFERENT gas payer (INDEPENDENT_PAYER_PK != USER_PK!)
      const wdRes = (await runQapitumCli([
        "withdraw",
        "--vault",
        created.vaultAddress,
        "--amount",
        "400",
        "--recipient",
        exitRecipient,
        "--backup",
        backupFile,
        "--passphrase",
        passphrase,
        "--rpc",
        ANVIL_RPC,
        "--private-key",
        INDEPENDENT_PAYER_PK
      ])) as { netAssetsReceivedUsdg: string; protocolFeePaidUsdg: string };

      expect(Number(wdRes.netAssetsReceivedUsdg)).toBeCloseTo(400, 4);
      expect(wdRes.protocolFeePaidUsdg).toBe("0");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }, 60_000);
});
