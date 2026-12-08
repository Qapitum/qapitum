import {
  bytesToHex,
  getAddress,
  hexToBytes,
  isAddress,
  keccak256,
  padHex,
  toHex,
  type Address,
  type Hex,
} from "viem";
import {
  CANONICAL_AUTH_MESSAGE_BYTES,
  QAPITUM_AUTH_DOMAIN_V1,
  QapitumAuthAction,
} from "./constants.js";

const MAX_UINT16 = 65_535n;
const MAX_UINT64 = (1n << 64n) - 1n;
const MAX_UINT128 = (1n << 128n) - 1n;
const MAX_UINT160 = (1n << 160n) - 1n;
const MAX_UINT256 = (1n << 256n) - 1n;
const ZERO_ADDRESS: Address = "0x0000000000000000000000000000000000000000";

export interface CanonicalAuthorizationInput {
  chainId: bigint | number;
  vault: Address;
  action: QapitumAuthAction;
  /**
   * Exact external ERC-4626 strategy contract bound to the vault (e.g. Morpho Steakhouse USDG).
   */
  strategyAddress?: Address;
  /**
   * Protocol fee ceiling committed by the vault in basis points (0..1000).
   */
  protocolFeeBps?: number | bigint;
  /**
   * Action-specific target address:
   *  - WITHDRAW_ASSETS / REDEEM_SHARES: underlying ERC-20 asset address (USDG)
   *  - ROTATE_PQ_KEY: new deployed pkBlob contract address
   *  - ENROLL_VAULT: QapitumVaultFactory address
   */
  targetAddress: Address;
  /**
   * Action-specific primary 256-bit value:
   *  - WITHDRAW_ASSETS: exact gross/requested USDG asset units
   *  - REDEEM_SHARES: exact lending vault share units to redeem
   *  - ROTATE_PQ_KEY: uint256(newPkBlobCodehash)
   *  - ENROLL_VAULT: uint256(pkBlobCodehash)
   */
  primaryAmount: bigint;
  /**
   * Destination recipient for withdrawals/redemptions, or vault owner for key rotation/enrollment.
   */
  recipient: Address;
  /**
   * Minimum net output required by recipient (slippage floor), or 0 for non-transfer actions.
   */
  minOutput: bigint;
  nonce: bigint;
  deadline: bigint;
  relayerFeeCap?: bigint;
  designatedRelayer?: Address;
}

export interface DecodedCanonicalAuthorization {
  domain: Hex;
  chainId: bigint;
  vault: Address;
  action: QapitumAuthAction;
  strategyAddress: Address;
  protocolFeeBps: number;
  targetAddress: Address;
  primaryAmount: bigint;
  recipient: Address;
  minOutput: bigint;
  nonce: bigint;
  deadline: bigint;
  relayerFeeCap: bigint;
  designatedRelayer: Address;
  digest: Hex;
}

function assertUintRange(name: string, val: bigint, min: bigint, max: bigint): void {
  if (val < min || val > max) {
    throw new Error(`${name} (${val}) out of bounds [${min}, ${max}]`);
  }
}

function normalizeAddr(name: string, addr: string): Address {
  if (!isAddress(addr, { strict: false })) {
    throw new Error(`Invalid ${name} address: ${addr}`);
  }
  return getAddress(addr);
}

function writeWordHex(buf: Uint8Array, wordIndex: number, wordHex32: Hex): void {
  const bytes = hexToBytes(wordHex32);
  if (bytes.length !== 32) {
    throw new Error(`Internal word encoding error at word ${wordIndex}`);
  }
  buf.set(bytes, wordIndex * 32);
}

/**
 * Encodes a Qapitum authorization into the canonical 320-byte (10 x 32-byte word) binary message.
 * Never signs JSON or ambiguous variable-length strings.
 *
 * Word layout:
 *   0 [0..32)    DOMAIN_TAG ("QAPITUM_PQ_AUTH_V1_MLDSA44\0\0\0\0\0\x01")
 *   1 [32..64)   uint256 chainId
 *   2 [64..96)   address vault (12 high zero bytes)
 *   3 [96..128)  packed (uint16 protocolFeeBps << 168) | (uint160 strategyAddress << 8) | uint8 action (9 high zero bytes)
 *   4 [128..160) address targetAddress (12 high zero bytes)
 *   5 [160..192) uint256 primaryAmount
 *   6 [192..224) address recipient (12 high zero bytes)
 *   7 [224..256) uint256 minOutput
 *   8 [256..288) packed (uint64 nonce << 192) | (uint64 deadline << 128) | uint128 relayerFeeCap
 *   9 [288..320) address designatedRelayer (12 high zero bytes)
 */
export function encodeCanonicalAuthorization(
  input: CanonicalAuthorizationInput
): Uint8Array {
  const chainId = BigInt(input.chainId);
  assertUintRange("chainId", chainId, 1n, MAX_UINT256);

  if (
    input.action !== QapitumAuthAction.WITHDRAW_ASSETS &&
    input.action !== QapitumAuthAction.REDEEM_SHARES &&
    input.action !== QapitumAuthAction.ROTATE_PQ_KEY &&
    input.action !== QapitumAuthAction.ENROLL_VAULT
  ) {
    throw new Error(`Unsupported QapitumAuthAction: ${String(input.action)}`);
  }

  const vault = normalizeAddr("vault", input.vault);
  const strategyAddress = normalizeAddr(
    "strategyAddress",
    input.strategyAddress ?? ZERO_ADDRESS
  );
  const protocolFeeBps = BigInt(input.protocolFeeBps ?? 0);
  assertUintRange("protocolFeeBps", protocolFeeBps, 0n, 10_000n);

  const targetAddress = normalizeAddr("targetAddress", input.targetAddress);
  const recipient = normalizeAddr("recipient", input.recipient);
  const designatedRelayer = normalizeAddr(
    "designatedRelayer",
    input.designatedRelayer ?? ZERO_ADDRESS
  );

  assertUintRange("primaryAmount", input.primaryAmount, 0n, MAX_UINT256);
  assertUintRange("minOutput", input.minOutput, 0n, MAX_UINT256);
  assertUintRange("nonce", input.nonce, 0n, MAX_UINT64);
  assertUintRange("deadline", input.deadline, 1n, MAX_UINT64);

  const relayerFeeCap = input.relayerFeeCap ?? 0n;
  assertUintRange("relayerFeeCap", relayerFeeCap, 0n, MAX_UINT128);

  if (
    (input.action === QapitumAuthAction.WITHDRAW_ASSETS ||
      input.action === QapitumAuthAction.REDEEM_SHARES) &&
    recipient === ZERO_ADDRESS
  ) {
    throw new Error("Withdrawal or redemption recipient cannot be the zero address");
  }

  const packedActionStrategyFee =
    (protocolFeeBps << 168n) | (BigInt(strategyAddress) << 8n) | BigInt(input.action);

  const packedExecutionMeta =
    (input.nonce << 192n) | (input.deadline << 128n) | relayerFeeCap;

  const out = new Uint8Array(CANONICAL_AUTH_MESSAGE_BYTES);
  writeWordHex(out, 0, QAPITUM_AUTH_DOMAIN_V1);
  writeWordHex(out, 1, padHex(toHex(chainId), { size: 32 }));
  writeWordHex(out, 2, padHex(vault, { size: 32 }));
  writeWordHex(out, 3, padHex(toHex(packedActionStrategyFee), { size: 32 }));
  writeWordHex(out, 4, padHex(targetAddress, { size: 32 }));
  writeWordHex(out, 5, padHex(toHex(input.primaryAmount), { size: 32 }));
  writeWordHex(out, 6, padHex(recipient, { size: 32 }));
  writeWordHex(out, 7, padHex(toHex(input.minOutput), { size: 32 }));
  writeWordHex(out, 8, padHex(toHex(packedExecutionMeta), { size: 32 }));
  writeWordHex(out, 9, padHex(designatedRelayer, { size: 32 }));

  return out;
}

function readAddressWord(bytes: Uint8Array, wordIndex: number, label: string): Address {
  const start = wordIndex * 32;
  for (let i = 0; i < 12; i++) {
    if (bytes[start + i] !== 0) {
      throw new Error(`Non-zero high padding in ${label} address word`);
    }
  }
  return getAddress(bytesToHex(bytes.slice(start + 12, start + 32)));
}

function readUint256Word(bytes: Uint8Array, wordIndex: number): bigint {
  const start = wordIndex * 32;
  return BigInt(bytesToHex(bytes.slice(start, start + 32)));
}

/**
 * Strictly parses and validates a 320-byte canonical binary Qapitum authorization message.
 */
export function decodeCanonicalAuthorization(
  message: Uint8Array | Hex
): DecodedCanonicalAuthorization {
  const bytes = typeof message === "string" ? hexToBytes(message) : message;
  if (bytes.length !== CANONICAL_AUTH_MESSAGE_BYTES) {
    throw new Error(
      `Canonical authorization must be ${CANONICAL_AUTH_MESSAGE_BYTES} bytes, got ${bytes.length}`
    );
  }

  const domain = bytesToHex(bytes.slice(0, 32));
  if (domain.toLowerCase() !== QAPITUM_AUTH_DOMAIN_V1.toLowerCase()) {
    throw new Error(`Invalid authorization domain tag: ${domain}`);
  }

  const chainId = readUint256Word(bytes, 1);
  if (chainId === 0n) {
    throw new Error("Invalid zero chainId in authorization");
  }

  const vault = readAddressWord(bytes, 2, "vault");

  const word3Start = 3 * 32;
  for (let i = 0; i < 9; i++) {
    if (bytes[word3Start + i] !== 0) {
      throw new Error("Non-zero high padding in action/strategy/fee word");
    }
  }
  const word3 = readUint256Word(bytes, 3);
  const actionRaw = word3 & 0xffn;
  if (actionRaw < 1n || actionRaw > 4n) {
    throw new Error(`Invalid authorization action code: ${actionRaw}`);
  }
  const action = Number(actionRaw) as QapitumAuthAction;
  const strategyRaw = (word3 >> 8n) & MAX_UINT160;
  const strategyAddress = getAddress(padHex(toHex(strategyRaw), { size: 20 }));
  const feeBpsRaw = (word3 >> 168n) & MAX_UINT16;
  if (feeBpsRaw > 10_000n) {
    throw new Error(`Invalid protocolFeeBps in authorization: ${feeBpsRaw}`);
  }
  const protocolFeeBps = Number(feeBpsRaw);

  const targetAddress = readAddressWord(bytes, 4, "targetAddress");
  const primaryAmount = readUint256Word(bytes, 5);
  const recipient = readAddressWord(bytes, 6, "recipient");
  const minOutput = readUint256Word(bytes, 7);

  const meta = readUint256Word(bytes, 8);
  const nonce = (meta >> 192n) & MAX_UINT64;
  const deadline = (meta >> 128n) & MAX_UINT64;
  const relayerFeeCap = meta & MAX_UINT128;

  const designatedRelayer = readAddressWord(bytes, 9, "designatedRelayer");

  return {
    domain,
    chainId,
    vault,
    action,
    strategyAddress,
    protocolFeeBps,
    targetAddress,
    primaryAmount,
    recipient,
    minOutput,
    nonce,
    deadline,
    relayerFeeCap,
    designatedRelayer,
    digest: keccak256(bytesToHex(bytes)),
  };
}
