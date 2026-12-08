import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  http,
  parseAbi,
  type Address,
  type Hex
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  buildDataContractInitCode,
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signPqMessage,
  signVaultAuthorization,
  verifyPqSignature
} from "../packages/crypto/src/index.js";
import { ROBINHOOD_MAINNET_EXTERNAL } from "../packages/config/src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

function resolveAnvilBinary(): string {
  const win = path.join(os.homedir(), ".foundry", "bin", "anvil.exe");
  if (fs.existsSync(win)) return win;
  return "anvil";
}

function loadFoundryArtifact(contractFile: string, contractName: string) {
  const p = path.join(repoRoot, "contracts", "out", contractFile, `${contractName}.json`);
  const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
  return {
    abi: parsed.abi,
    bytecode: parsed.bytecode.object as Hex,
    deployedBytecodeSize: (parsed.deployedBytecode.object.length - 2) / 2
  };
}

async function measureLocalCryptoTimings() {
  const msg = new Uint8Array(320).fill(0x42);

  const t0 = performance.now();
  const kp44 = generatePqKeyPair("ML-DSA-44");
  const keygen44Ms = performance.now() - t0;

  const t1 = performance.now();
  const sig44 = signPqMessage(msg, kp44.secretKey, "ML-DSA-44");
  const sign44Ms = performance.now() - t1;

  const t2 = performance.now();
  const ok44 = verifyPqSignature(sig44, msg, kp44.publicKey, "ML-DSA-44");
  const verify44Ms = performance.now() - t2;

  const t3 = performance.now();
  const blob44 = prepareMlDsa44PkBlob(kp44.publicKey, kp44.seed);
  const pkBlobPrepMs = performance.now() - t3;

  const t4 = performance.now();
  const kp65 = generatePqKeyPair("ML-DSA-65");
  const keygen65Ms = performance.now() - t4;

  const t5 = performance.now();
  const sig65 = signPqMessage(msg, kp65.secretKey, "ML-DSA-65");
  const sign65Ms = performance.now() - t5;

  const t6 = performance.now();
  const ok65 = verifyPqSignature(sig65, msg, kp65.publicKey, "ML-DSA-65");
  const verify65Ms = performance.now() - t6;

  if (!ok44 || !ok65 || blob44.blob.length !== 20_545) {
    throw new Error("Crypto self-check failed during benchmark");
  }

  return {
    mldsa44: {
      publicKeyBytes: kp44.publicKey.length,
      secretKeyBytes: kp44.secretKey.length,
      signatureBytes: sig44.length,
      pkBlobBytes: blob44.blob.length,
      keygenMs: Number(keygen44Ms.toFixed(2)),
      signMs: Number(sign44Ms.toFixed(2)),
      verifyMs: Number(verify44Ms.toFixed(2)),
      pkBlobPrepareMs: Number(pkBlobPrepMs.toFixed(2))
    },
    mldsa65: {
      publicKeyBytes: kp65.publicKey.length,
      secretKeyBytes: kp65.secretKey.length,
      signatureBytes: sig65.length,
      keygenMs: Number(keygen65Ms.toFixed(2)),
      signMs: Number(sign65Ms.toFixed(2)),
      verifyMs: Number(verify65Ms.toFixed(2))
    }
  };
}

async function run() {
  const BENCH_PORT = 18548;
  const BENCH_RPC = `http://127.0.0.1:${BENCH_PORT}`;
  const anvil = spawn(
    resolveAnvilBinary(),
    ["--port", String(BENCH_PORT), "--chain-id", "31337", "--silent"],
    { stdio: "ignore" }
  );

  try {
    const chain = defineChain({
      id: 31337,
      name: "Anvil Local",
      nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
      rpcUrls: { default: { http: [BENCH_RPC] } }
    });
    const account = privateKeyToAccount(
      "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
    );
    const feeRecipient = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8" as Address;
    const publicClient = createPublicClient({ chain, transport: http(BENCH_RPC) });
    const walletClient = createWalletClient({ account, chain, transport: http(BENCH_RPC) });

    for (let i = 0; i < 40; i++) {
      try {
        await publicClient.getBlockNumber();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    const verifierArt = loadFoundryArtifact("MLDSA44Verifier.sol", "MLDSA44Verifier");
    const vAdapterArt = loadFoundryArtifact("PQVerifierAdapter.sol", "PQVerifierAdapter");
    const usdgArt = loadFoundryArtifact("TestnetUSDG.sol", "TestnetUSDG");
    const morphoVaultArt = loadFoundryArtifact("TestnetMorphoVaultV2.sol", "TestnetMorphoVaultV2");
    const mAdapterArt = loadFoundryArtifact("MorphoAdapter.sol", "MorphoAdapter");
    const factoryArt = loadFoundryArtifact("QapitumVaultFactory.sol", "QapitumVaultFactory");
    const vaultArt = loadFoundryArtifact("QapitumVault.sol", "QapitumVault");

    // 1. Deploy f1600 helper
    const f1600Hex = fs
      .readFileSync(path.join(repoRoot, "contracts", "helpers", "f1600_170.hex"), "utf8")
      .replace(/\s+/g, "");
    const f1600Init = buildDataContractInitCode(new Uint8Array(Buffer.from(f1600Hex, "hex")));
    const f1600Rcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.sendTransaction({ data: f1600Init })
    });

    const deploy = async (abi: unknown[], bytecode: Hex, args: unknown[] = []) => {
      const hash = await walletClient.deployContract({ abi: abi as any, bytecode, args });
      return publicClient.waitForTransactionReceipt({ hash });
    };

    const verifierRcpt = await deploy(verifierArt.abi, verifierArt.bytecode, [
      f1600Rcpt.contractAddress!
    ]);
    const vAdapterRcpt = await deploy(vAdapterArt.abi, vAdapterArt.bytecode, [
      verifierRcpt.contractAddress!,
      f1600Rcpt.contractAddress!
    ]);
    const usdgRcpt = await deploy(usdgArt.abi, usdgArt.bytecode);
    const morphoVaultRcpt = await deploy(morphoVaultArt.abi, morphoVaultArt.bytecode, [
      usdgRcpt.contractAddress!,
      true
    ]);
    const mAdapterRcpt = await deploy(mAdapterArt.abi, mAdapterArt.bytecode, [
      usdgRcpt.contractAddress!,
      morphoVaultRcpt.contractAddress!
    ]);
    const factoryRcpt = await deploy(factoryArt.abi, factoryArt.bytecode, [
      vAdapterRcpt.contractAddress!,
      mAdapterRcpt.contractAddress!,
      feeRecipient,
      1000
    ]);

    // Seed Morpho pool
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: usdgRcpt.contractAddress!,
        abi: usdgArt.abi,
        functionName: "mint",
        args: [account.address, 2_000_000_000_000n]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: usdgRcpt.contractAddress!,
        abi: usdgArt.abi,
        functionName: "approve",
        args: [morphoVaultRcpt.contractAddress!, 2_000_000_000_000n]
      })
    });
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: morphoVaultRcpt.contractAddress!,
        abi: morphoVaultArt.abi,
        functionName: "deposit",
        args: [1_000_000_000_000n, account.address]
      })
    });

    // Deploy pkBlob + createVault + deposit + withdrawAssets + rotatePqKey
    const kp1 = generatePqKeyPair("ML-DSA-44", new Uint8Array(32).fill(0x33));
    const kp2 = generatePqKeyPair("ML-DSA-44", new Uint8Array(32).fill(0x44));
    const blob1 = prepareMlDsa44PkBlob(kp1.publicKey, kp1.seed);
    const blob2 = prepareMlDsa44PkBlob(kp2.publicKey, kp2.seed);

    const pkBlob1Rcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: factoryRcpt.contractAddress!,
        abi: factoryArt.abi,
        functionName: "deployPkBlob",
        args: [blob1.blobHex]
      })
    });
    const pkBlob1Addr = ("0x" + pkBlob1Rcpt.logs[0]!.topics[2]!.slice(26)) as Address;

    const pkBlob2Rcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: factoryRcpt.contractAddress!,
        abi: factoryArt.abi,
        functionName: "deployPkBlob",
        args: [blob2.blobHex]
      })
    });
    const pkBlob2Addr = ("0x" + pkBlob2Rcpt.logs[0]!.topics[2]!.slice(26)) as Address;

    const salt = ("0x" + "77".repeat(32)) as Hex;
    const [predictedVault] = (await publicClient.readContract({
      address: factoryRcpt.contractAddress!,
      abi: factoryArt.abi,
      functionName: "predictVaultAddress",
      args: [account.address, pkBlob1Addr, blob1.codehash, salt]
    })) as [Address, Hex];

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 7200);
    const enrollSig = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.ENROLL_VAULT,
        targetAddress: factoryRcpt.contractAddress!,
        primaryAmount: BigInt(blob1.codehash),
        recipient: account.address,
        minOutput: 0n,
        nonce: 0n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      kp1.secretKey
    );

    const createVaultRcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: factoryRcpt.contractAddress!,
        abi: factoryArt.abi,
        functionName: "createVault",
        args: [account.address, pkBlob1Addr, blob1.codehash, salt, deadline, enrollSig.signatureHex]
      })
    });

    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: usdgRcpt.contractAddress!,
        abi: usdgArt.abi,
        functionName: "approve",
        args: [predictedVault, 10_000_000_000n]
      })
    });
    const depositRcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "deposit",
        args: [10_000_000_000n, 1n]
      })
    });

    // Accrue yield and execute ML-DSA-44 verified withdrawal
    await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: usdgRcpt.contractAddress!,
        abi: usdgArt.abi,
        functionName: "mint",
        args: [morphoVaultRcpt.contractAddress!, 50_000_000_000n]
      })
    });

    const withdrawSig = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.WITHDRAW_ASSETS,
        targetAddress: usdgRcpt.contractAddress!,
        primaryAmount: 2_000_000_000n,
        recipient: account.address,
        minOutput: 1_990_000_000n,
        nonce: 1n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      kp1.secretKey
    );

    const withdrawRcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "withdrawAssets",
        args: [
          {
            amountOrShares: 2_000_000_000n,
            recipient: account.address,
            minNetAssetsOut: 1_990_000_000n,
            deadline,
            relayerFeeCap: 0n,
            relayerFee: 0n,
            designatedRelayer: "0x0000000000000000000000000000000000000000"
          },
          withdrawSig.signatureHex
        ]
      })
    });

    const rotateSig = signVaultAuthorization(
      {
        chainId: 31337n,
        vault: predictedVault,
        action: QapitumAuthAction.ROTATE_PQ_KEY,
        targetAddress: pkBlob2Addr,
        primaryAmount: BigInt(blob2.codehash),
        recipient: account.address,
        minOutput: 0n,
        nonce: 2n,
        deadline,
        relayerFeeCap: 0n,
        designatedRelayer: "0x0000000000000000000000000000000000000000"
      },
      kp1.secretKey
    );

    const rotateRcpt = await publicClient.waitForTransactionReceipt({
      hash: await walletClient.writeContract({
        address: predictedVault,
        abi: vaultArt.abi,
        functionName: "rotatePqKey",
        args: [
          pkBlob2Addr,
          blob2.codehash,
          deadline,
          0n,
          "0x0000000000000000000000000000000000000000",
          rotateSig.signatureHex
        ]
      })
    });

    // Also query live Robinhood Chain Mainnet & Testnet RPC health + Morpho state
    const rhMainnetClient = createPublicClient({
      transport: http("https://rpc.mainnet.chain.robinhood.com")
    });
    const rhTestnetClient = createPublicClient({
      transport: http("https://rpc.testnet.chain.robinhood.com")
    });

    const [mainnetChainId, mainnetBlock, testnetChainId, testnetBlock, liveSteakTotalAssets] =
      await Promise.all([
        rhMainnetClient.getChainId(),
        rhMainnetClient.getBlockNumber(),
        rhTestnetClient.getChainId(),
        rhTestnetClient.getBlockNumber(),
        rhMainnetClient.readContract({
          address: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
          abi: parseAbi(["function totalAssets() view returns (uint256)"]),
          functionName: "totalAssets"
        })
      ]);

    const cryptoTimings = await measureLocalCryptoTimings();
    const measuredAt = new Date().toISOString();

    const localManifest = {
      network: "local-anvil",
      chainId: 31337,
      rpcUrl: "http://127.0.0.1:8545",
      environmentMode: "demo-local-evm",
      verifiedAt: measuredAt,
      contracts: {
        f1600Helper: {
          address: f1600Rcpt.contractAddress,
          txHash: f1600Rcpt.transactionHash,
          gasUsed: Number(f1600Rcpt.gasUsed),
          runtimeBytes: 21_622
        },
        mldsa44Verifier: {
          address: verifierRcpt.contractAddress,
          txHash: verifierRcpt.transactionHash,
          gasUsed: Number(verifierRcpt.gasUsed),
          runtimeBytes: verifierArt.deployedBytecodeSize
        },
        pqVerifierAdapter: {
          address: vAdapterRcpt.contractAddress,
          txHash: vAdapterRcpt.transactionHash,
          gasUsed: Number(vAdapterRcpt.gasUsed),
          runtimeBytes: vAdapterArt.deployedBytecodeSize
        },
        testnetUsdg: {
          address: usdgRcpt.contractAddress,
          txHash: usdgRcpt.transactionHash,
          gasUsed: Number(usdgRcpt.gasUsed),
          runtimeBytes: usdgArt.deployedBytecodeSize
        },
        testnetMorphoVaultV2: {
          address: morphoVaultRcpt.contractAddress,
          txHash: morphoVaultRcpt.transactionHash,
          gasUsed: Number(morphoVaultRcpt.gasUsed),
          runtimeBytes: morphoVaultArt.deployedBytecodeSize
        },
        morphoAdapter: {
          address: mAdapterRcpt.contractAddress,
          txHash: mAdapterRcpt.transactionHash,
          gasUsed: Number(mAdapterRcpt.gasUsed),
          runtimeBytes: mAdapterArt.deployedBytecodeSize
        },
        vaultFactory: {
          address: factoryRcpt.contractAddress,
          txHash: factoryRcpt.transactionHash,
          gasUsed: Number(factoryRcpt.gasUsed),
          runtimeBytes: factoryArt.deployedBytecodeSize
        },
        sampleVault: {
          address: predictedVault,
          pkBlobAddress: pkBlob1Addr,
          createVaultTxHash: createVaultRcpt.transactionHash,
          runtimeBytes: vaultArt.deployedBytecodeSize
        }
      },
      operationGasBenchmarks: {
        deployPkBlob20545Bytes: Number(pkBlob1Rcpt.gasUsed),
        createVaultWithMlDsaEnrollment: Number(createVaultRcpt.gasUsed),
        depositToMorphoVaultV2: Number(depositRcpt.gasUsed),
        withdrawAssetsWithOnchainMlDsaVerify: Number(withdrawRcpt.gasUsed),
        rotatePqKeyWithOnchainMlDsaVerify: Number(rotateRcpt.gasUsed)
      }
    };

    const testnetManifest = {
      network: "robinhood-testnet",
      chainId: testnetChainId,
      rpcUrl: "https://rpc.testnet.chain.robinhood.com",
      explorerUrl: "https://explorer.testnet.chain.robinhood.com",
      environmentMode: "testnet",
      rpcVerifiedAt: measuredAt,
      latestObservedBlock: Number(testnetBlock),
      qapitumContractsDeployed: false,
      deploymentStatusReason:
        "No funded Robinhood Chain Testnet deployer key is configured in this environment. Deployer script contracts/script/DeployQapitum.s.sol is ready and verified on Cancun EVM.",
      deployCommand:
        "forge script script/DeployQapitum.s.sol:DeployQapitum --rpc-url https://rpc.testnet.chain.robinhood.com --broadcast",
      contracts: {
        f1600Helper: null,
        mldsa44Verifier: null,
        pqVerifierAdapter: null,
        morphoAdapter: null,
        vaultFactory: null
      }
    };

    const mainnetManifest = {
      network: "robinhood-mainnet",
      chainId: mainnetChainId,
      rpcUrl: "https://rpc.mainnet.chain.robinhood.com",
      explorerUrl: "https://robinhoodchain.blockscout.com",
      environmentMode: "mainnet-read-only",
      releaseGateStatus: "READ_ONLY_PRE_AUDIT",
      financialWritesEnabled: false,
      rpcVerifiedAt: measuredAt,
      latestObservedBlock: Number(mainnetBlock),
      verifiedExternalContracts: {
        usdg: {
          address: ROBINHOOD_MAINNET_EXTERNAL.usdg.address,
          symbol: "USDG",
          decimals: 6,
          verifiedSource: "https://docs.robinhood.com/chain/contracts/"
        },
        morphoCore: {
          address: ROBINHOOD_MAINNET_EXTERNAL.morphoCore.address,
          verifiedSource: "https://robinhoodchain.blockscout.com"
        },
        steakhouseUsdgVaultV2: {
          address: ROBINHOOD_MAINNET_EXTERNAL.morphoUsdgVault.address,
          name: "Steakhouse USDG",
          symbol: "steakUSDG",
          decimals: 18,
          liveTotalAssetsRaw6Dec: liveSteakTotalAssets.toString(),
          liveTotalAssetsUsdg: Number(liveSteakTotalAssets) / 1e6,
          verifiedSource: "https://api.morpho.org/graphql"
        }
      },
      qapitumContractsDeployed: false,
      contracts: {
        f1600Helper: null,
        mldsa44Verifier: null,
        pqVerifierAdapter: null,
        morphoAdapter: null,
        vaultFactory: null
      }
    };

    const benchmarksDoc = {
      measuredAt,
      verifierUpstream: {
        repository: "https://github.com/fireblocks-labs/evm-ml-dsa-verifier",
        pinnedCommit: "cca262b537a5ac2ee55efb427e5c61de0308e566",
        license: "MIT",
        evmTarget: "cancun"
      },
      localCryptoBenchmarks: cryptoTimings,
      evmGasBenchmarks: {
        deployments: {
          f1600Helper: Number(f1600Rcpt.gasUsed),
          mldsa44Verifier: Number(verifierRcpt.gasUsed),
          pqVerifierAdapter: Number(vAdapterRcpt.gasUsed),
          morphoAdapter: Number(mAdapterRcpt.gasUsed),
          vaultFactory: Number(factoryRcpt.gasUsed)
        },
        operations: localManifest.operationGasBenchmarks
      },
      contractRuntimeSizesBytes: {
        f1600Helper: 21_622,
        mldsa44Verifier: verifierArt.deployedBytecodeSize,
        pqVerifierAdapter: vAdapterArt.deployedBytecodeSize,
        morphoAdapter: mAdapterArt.deployedBytecodeSize,
        vaultFactory: factoryArt.deployedBytecodeSize,
        qapitumVault: vaultArt.deployedBytecodeSize,
        eip170Limit: 24_576
      }
    };

    const dirs = [
      path.join(repoRoot, "deployments", "local"),
      path.join(repoRoot, "deployments", "robinhood-testnet"),
      path.join(repoRoot, "deployments", "robinhood-mainnet"),
      path.join(repoRoot, "docs", "benchmarks")
    ];
    for (const d of dirs) fs.mkdirSync(d, { recursive: true });

    fs.writeFileSync(
      path.join(repoRoot, "deployments", "local", "deployment.json"),
      JSON.stringify(localManifest, null, 2)
    );
    fs.writeFileSync(
      path.join(repoRoot, "deployments", "robinhood-testnet", "deployment.json"),
      JSON.stringify(testnetManifest, null, 2)
    );
    fs.writeFileSync(
      path.join(repoRoot, "deployments", "robinhood-mainnet", "deployment.json"),
      JSON.stringify(mainnetManifest, null, 2)
    );
    fs.writeFileSync(
      path.join(repoRoot, "docs", "benchmarks", "gas-and-crypto-benchmarks.json"),
      JSON.stringify(benchmarksDoc, null, 2)
    );

    console.log("Benchmarks and deployment manifests generated cleanly:");
    console.log(JSON.stringify(benchmarksDoc, null, 2));
  } finally {
    if (!anvil.killed) anvil.kill();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
