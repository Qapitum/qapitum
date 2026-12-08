import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  encodeAbiParameters,
  getAddress,
  getContractAddress,
  getCreate2Address,
  keccak256,
  parseAbiParameters,
  toHex
} from "viem";
import {
  generatePqKeyPair,
  prepareMlDsa44PkBlob,
  QapitumAuthAction,
  signVaultAuthorization
} from "../packages/crypto/src/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const DEPLOYER = getAddress("0x0000000000000000000000000000000000de9101");
const OWNER_1 = getAddress("0x00000000000000000000000000000000000a11ce");
const RECIPIENT_1 = getAddress("0x000000000000000000000000000000000000b0b1");
const RELAYER_1 = getAddress("0x000000000000000000000000000000000000ee1a");
const FEE_RECIPIENT = getAddress("0x0000000000000000000000000000000000fee001");
const ZERO_ADDR = getAddress("0x0000000000000000000000000000000000000000");

const FEE_BPS = 1000; // 10.00% realized yield fee
const CHAIN_ID = 31337n;
const DEADLINE = 1_800_000_000n;
const USER_SALT_1 = ("0x" + "01".repeat(32)) as `0x${string}`;
const USER_SALT_ZERO_FEE = ("0x" + "02".repeat(32)) as `0x${string}`;

// Deterministic CREATE addresses from DEPLOYER at nonces 0..7
const f1600Helper = getContractAddress({ from: DEPLOYER, nonce: 0n });
const mldsa44Verifier = getContractAddress({ from: DEPLOYER, nonce: 1n });
const verifierAdapter = getContractAddress({ from: DEPLOYER, nonce: 2n });
const testnetUsdg = getContractAddress({ from: DEPLOYER, nonce: 3n });
const testnetMorphoVault = getContractAddress({ from: DEPLOYER, nonce: 4n });
const morphoAdapter = getContractAddress({ from: DEPLOYER, nonce: 5n });
const vaultFactory = getContractAddress({ from: DEPLOYER, nonce: 6n });
const zeroFeeFactory = getContractAddress({ from: DEPLOYER, nonce: 7n });

// Contract accounts start at EIP-161 nonce 1
const pkBlob1Addr = getContractAddress({ from: vaultFactory, nonce: 1n });
const pkBlob2Addr = getContractAddress({ from: vaultFactory, nonce: 2n });

const vaultArtifactPath = path.join(
  repoRoot,
  "contracts",
  "out",
  "QapitumVault.sol",
  "QapitumVault.json"
);
const vaultArtifact = JSON.parse(fs.readFileSync(vaultArtifactPath, "utf8"));
const vaultCreationCode = vaultArtifact.bytecode.object as `0x${string}`;

// Deterministic FIPS 204 ML-DSA-44 keypairs
const seed1 = new Uint8Array(32).fill(0x11);
const seed2 = new Uint8Array(32).fill(0x22);
const kp1 = generatePqKeyPair("ML-DSA-44", seed1);
const kp2 = generatePqKeyPair("ML-DSA-44", seed2);

const pkBlob1 = prepareMlDsa44PkBlob(kp1.publicKey, seed1);
const pkBlob2 = prepareMlDsa44PkBlob(kp2.publicKey, seed2);
const pkBlob1Hex = pkBlob1.blobHex;
const pkBlob2Hex = pkBlob2.blobHex;
const pkBlob1Codehash = pkBlob1.codehash;
const pkBlob2Codehash = pkBlob2.codehash;
const trDigest1 = keccak256(pkBlob1.trHex);
const trDigest2 = keccak256(pkBlob2.trHex);

function predictVault(
  factoryAddr: `0x${string}`,
  owner: `0x${string}`,
  pkBlobAddr: `0x${string}`,
  pkBlobCodehash: `0x${string}`,
  trDigest: `0x${string}`,
  userSalt: `0x${string}`,
  feeRecipient: `0x${string}`,
  feeBps: number
): `0x${string}` {
  const fullSalt = keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        "address, address, bytes32, address, uint16, bytes32"
      ),
      [owner, pkBlobAddr, pkBlobCodehash, feeRecipient, feeBps, userSalt]
    )
  );
  const constructorArgs = encodeAbiParameters(
    parseAbiParameters(
      "address, address, address, address, bytes32, bytes32, address, uint16"
    ),
    [
      owner,
      verifierAdapter,
      morphoAdapter,
      pkBlobAddr,
      pkBlobCodehash,
      trDigest,
      feeRecipient,
      feeBps
    ]
  );
  const initCode = (vaultCreationCode + constructorArgs.slice(2)) as `0x${string}`;
  return getCreate2Address({
    from: factoryAddr,
    salt: fullSalt,
    bytecodeHash: keccak256(initCode)
  });
}

const vault1 = predictVault(
  vaultFactory,
  OWNER_1,
  pkBlob1Addr,
  pkBlob1Codehash,
  trDigest1,
  USER_SALT_1,
  FEE_RECIPIENT,
  FEE_BPS
);

const vaultZeroFee = predictVault(
  zeroFeeFactory,
  OWNER_1,
  pkBlob1Addr,
  pkBlob1Codehash,
  trDigest1,
  USER_SALT_ZERO_FEE,
  ZERO_ADDR,
  0
);

// Enrollment authorizations (nonce = 0, targetAddress = factory, primaryAmount = pkBlobCodehash, recipient = owner)
const enrollVault1 = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.ENROLL_VAULT,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: vaultFactory,
    primaryAmount: BigInt(pkBlob1Codehash),
    recipient: OWNER_1,
    minOutput: 0n,
    nonce: 0n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const enrollVaultZeroFee = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vaultZeroFee,
    action: QapitumAuthAction.ENROLL_VAULT,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: 0,
    targetAddress: zeroFeeFactory,
    primaryAmount: BigInt(pkBlob1Codehash),
    recipient: OWNER_1,
    minOutput: 0n,
    nonce: 0n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

// Asset withdrawal vectors
const withdraw1PartialYield = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: 440_000_000n,
    recipient: RECIPIENT_1,
    minOutput: 430_000_000n,
    nonce: 1n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const withdraw2Relayed = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: 220_000_000n,
    recipient: RECIPIENT_1,
    minOutput: 210_000_000n,
    nonce: 2n,
    deadline: DEADLINE,
    relayerFeeCap: 1_000_000n,
    designatedRelayer: RELAYER_1
  },
  kp1.secretKey
);

// Share redemption vectors (targetAddress = ASSET = testnetUsdg!)
const ONE_THOUSAND_SHARES = 1_000_000_000n * 1_000_000_000_000n;
const FIVE_HUNDRED_SHARES = 500_000_000n * 1_000_000_000_000n;

const redeem1Half = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.REDEEM_SHARES,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: FIVE_HUNDRED_SHARES,
    recipient: RECIPIENT_1,
    minOutput: 1n,
    nonce: 1n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const redeem2RemainingHalf = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.REDEEM_SHARES,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: FIVE_HUNDRED_SHARES,
    recipient: RECIPIENT_1,
    minOutput: 1n,
    nonce: 2n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

// Key rotation vector (targetAddress = newPkBlob, primaryAmount = newPkBlobCodehash, recipient = OWNER_1)
const rotateKey1To2 = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.ROTATE_PQ_KEY,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: pkBlob2Addr,
    primaryAmount: BigInt(pkBlob2Codehash),
    recipient: OWNER_1,
    minOutput: 0n,
    nonce: 1n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const withdrawAfterRotateKey2 = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vault1,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: 300_000_000n,
    recipient: RECIPIENT_1,
    minOutput: 290_000_000n,
    nonce: 2n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp2.secretKey
);

const withdrawWrongChain = signVaultAuthorization(
  {
    chainId: 999999n,
    vault: vault1,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: FEE_BPS,
    targetAddress: testnetUsdg,
    primaryAmount: 440_000_000n,
    recipient: RECIPIENT_1,
    minOutput: 430_000_000n,
    nonce: 1n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const redeemZeroFeeFull = signVaultAuthorization(
  {
    chainId: CHAIN_ID,
    vault: vaultZeroFee,
    action: QapitumAuthAction.REDEEM_SHARES,
    strategyAddress: testnetMorphoVault,
    protocolFeeBps: 0,
    targetAddress: testnetUsdg,
    primaryAmount: ONE_THOUSAND_SHARES,
    recipient: RECIPIENT_1,
    minOutput: 1n,
    nonce: 1n,
    deadline: DEADLINE,
    relayerFeeCap: 0n,
    designatedRelayer: ZERO_ADDR
  },
  kp1.secretKey
);

const output = {
  addresses: {
    deployer: DEPLOYER,
    owner1: OWNER_1,
    recipient1: RECIPIENT_1,
    relayer1: RELAYER_1,
    feeRecipient: FEE_RECIPIENT,
    f1600Helper,
    mldsa44Verifier,
    verifierAdapter,
    testnetUsdg,
    testnetMorphoVault,
    morphoAdapter,
    vaultFactory,
    zeroFeeFactory,
    pkBlob1Addr,
    pkBlob2Addr,
    vault1,
    vaultZeroFee
  },
  params: {
    feeBps: FEE_BPS,
    chainId: Number(CHAIN_ID),
    deadline: Number(DEADLINE),
    userSalt1: USER_SALT_1,
    userSaltZeroFee: USER_SALT_ZERO_FEE
  },
  keys: {
    pk1Hex: kp1.publicKeyHex,
    pkBlob1Hex,
    pkBlob1Codehash,
    trDigest1,
    pk2Hex: kp2.publicKeyHex,
    pkBlob2Hex,
    pkBlob2Codehash,
    trDigest2
  },
  signatures: {
    enrollVault1: enrollVault1.signatureHex,
    enrollVaultZeroFee: enrollVaultZeroFee.signatureHex,
    withdraw1PartialYield: withdraw1PartialYield.signatureHex,
    withdraw2Relayed: withdraw2Relayed.signatureHex,
    redeem1Half: redeem1Half.signatureHex,
    redeem2RemainingHalf: redeem2RemainingHalf.signatureHex,
    rotateKey1To2: rotateKey1To2.signatureHex,
    withdrawAfterRotateKey2: withdrawAfterRotateKey2.signatureHex,
    withdrawWrongChain: withdrawWrongChain.signatureHex,
    redeemZeroFeeFull: redeemZeroFeeFull.signatureHex
  }
};

const outDir = path.join(repoRoot, "contracts", "test", "fixtures");
fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, "mldsa44-vectors.json");
fs.writeFileSync(outPath, JSON.stringify(output, null, 2));
console.log("Generated deterministic ML-DSA-44 Foundry vectors:", outPath);
console.log("Predicted vault1:", vault1);
