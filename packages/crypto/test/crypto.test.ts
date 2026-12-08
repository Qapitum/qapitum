import { execFileSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bytesToHex, hexToBytes } from "viem";
import {
  CANONICAL_AUTH_MESSAGE_BYTES,
  MLDSA44_LATTICE,
  ML_DSA_SPECS,
  ML_KEM_768_SPECS,
  QapitumAuthAction,
  centredLiftT1,
  createDeviceTransferEnvelope,
  createEncryptedBackup,
  decodeCanonicalAuthorization,
  encodeCanonicalAuthorization,
  generateDeviceTransferKemKeyPair,
  generatePqKeyPair,
  openDeviceTransferEnvelope,
  prepareMlDsa44PkBlob,
  restoreEncryptedBackup,
  signPqMessage,
  signVaultAuthorization,
  validateMlDsa44PublicKey,
  verifyPkBlobMatchesPublicKey,
  verifyPqSignature,
} from "../src/index.js";

const SEED_HEX_1 =
  "0x0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20";
const SEED_HEX_2 =
  "0xcafecafecafecafecafecafecafecafecafecafecafecafecafecafecafecafe";

describe("@qapitum/crypto: NIST FIPS 204 ML-DSA & Fireblocks pkBlob interoperability", () => {
  it("generates deterministic ML-DSA-44 and ML-DSA-65 keypairs with exact FIPS 204 lengths", () => {
    const kp44 = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    expect(kp44.publicKey.length).toBe(ML_DSA_SPECS["ML-DSA-44"].publicKeyBytes);
    expect(kp44.secretKey.length).toBe(ML_DSA_SPECS["ML-DSA-44"].secretKeyBytes);

    const kp44Again = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    expect(kp44Again.publicKeyHex).toBe(kp44.publicKeyHex);
    expect(kp44Again.fingerprint).toBe(kp44.fingerprint);

    const kp65 = generatePqKeyPair("ML-DSA-65", hexToBytes(SEED_HEX_1));
    expect(kp65.publicKey.length).toBe(ML_DSA_SPECS["ML-DSA-65"].publicKeyBytes);
    expect(kp65.secretKey.length).toBe(ML_DSA_SPECS["ML-DSA-65"].secretKeyBytes);
  });

  it("signs and verifies valid ML-DSA-44 messages and rejects bit flips, malformed sizes, and mismatched parameter sets", () => {
    const kp44 = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    const kp65 = generatePqKeyPair("ML-DSA-65", hexToBytes(SEED_HEX_2));
    const msg = new TextEncoder().encode("qapitum-fips204-test-message");

    const sig44 = signPqMessage(msg, kp44.secretKey, "ML-DSA-44");
    expect(sig44.length).toBe(2420);
    expect(verifyPqSignature(sig44, msg, kp44.publicKey, "ML-DSA-44")).toBe(true);

    // Flip 1 bit in c_tilde (byte 0), z (byte 120), and hint h (byte 2400)
    for (const pos of [0, 120, 2400]) {
      const mutated = new Uint8Array(sig44);
      mutated[pos]! ^= 0x01;
      expect(verifyPqSignature(mutated, msg, kp44.publicKey, "ML-DSA-44")).toBe(false);
    }

    // Mutate message
    const badMsg = new Uint8Array(msg);
    badMsg[4]! ^= 0x01;
    expect(verifyPqSignature(sig44, badMsg, kp44.publicKey, "ML-DSA-44")).toBe(false);

    // Malformed signature lengths (2419 / 2421)
    expect(
      verifyPqSignature(sig44.slice(0, 2419), msg, kp44.publicKey, "ML-DSA-44")
    ).toBe(false);
    const overLongSig = new Uint8Array(2421);
    overLongSig.set(sig44, 0);
    expect(verifyPqSignature(overLongSig, msg, kp44.publicKey, "ML-DSA-44")).toBe(
      false
    );

    // Mismatched parameter set (ML-DSA-44 sig verified as ML-DSA-65 or with ML-DSA-65 pk)
    expect(verifyPqSignature(sig44, msg, kp44.publicKey, "ML-DSA-65")).toBe(false);
    expect(verifyPqSignature(sig44, msg, kp65.publicKey, "ML-DSA-44")).toBe(false);
  });

  it("rejects degenerate ML-DSA-44 keys (both t1 = 0 and maximal t1 = 1023) and truncated/overlong keys", () => {
    // Confirm centred-lift math catches both ends of [0..1023]:
    expect(centredLiftT1(0)).toBe(0);
    expect(centredLiftT1(1023)).toBe(-1); // 1023 * 8192 = 8,380,416 = q - 1

    const honest = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    expect(validateMlDsa44PublicKey(honest.publicKey, honest.seed).valid).toBe(true);

    // Zero t1 degenerate key: rho || 0x00^1280
    const zeroT1Pk = new Uint8Array(1312);
    zeroT1Pk.set(honest.publicKey.slice(0, 32), 0);
    const zeroRes = validateMlDsa44PublicKey(zeroT1Pk);
    expect(zeroRes.valid).toBe(false);
    expect(zeroRes.largeLiftCoefficients).toBe(0);
    expect(() => prepareMlDsa44PkBlob(zeroT1Pk)).toThrow(/Degenerate/);

    // Maximal t1 = 1023 degenerate key: rho || 0xff^1280
    const maxT1Pk = new Uint8Array(1312);
    maxT1Pk.fill(0xff);
    maxT1Pk.set(honest.publicKey.slice(0, 32), 0);
    const maxRes = validateMlDsa44PublicKey(maxT1Pk);
    expect(maxRes.valid).toBe(false);
    expect(maxRes.largeLiftCoefficients).toBe(0);
    expect(() => prepareMlDsa44PkBlob(maxT1Pk)).toThrow(/Degenerate/);

    // Over-long 1,313-byte pk (Wycheproof tcId 65 trailing 0x00 hazard)
    const overLongPk = new Uint8Array(1313);
    overLongPk.set(honest.publicKey, 0);
    expect(validateMlDsa44PublicKey(overLongPk).valid).toBe(false);

    // Wrong KeyGen seed xi
    expect(
      validateMlDsa44PublicKey(honest.publicKey, hexToBytes(SEED_HEX_2)).valid
    ).toBe(false);
  });

  it("produces a 20,545-byte pkBlob bit-for-bit identical to Fireblocks prepare/prepare.py", () => {
    const kp = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_2));
    const tsBlob = prepareMlDsa44PkBlob(kp.publicKey, kp.seed);
    expect(tsBlob.blob.length).toBe(MLDSA44_LATTICE.PK_BLOB_BYTES);
    expect(tsBlob.blob[0]).toBe(0x00);
    expect(tsBlob.seedVerified).toBe(true);

    // Cross-validate against upstream Python prepare/prepare.py (python3 on Linux/macOS, python on Windows)
    const preparePy = path.resolve(
      __dirname,
      "../../../contracts/prepare/prepare.py"
    );
    let pyHex = "";
    for (const bin of ["python3", "python"]) {
      try {
        pyHex = execFileSync(bin, [preparePy, kp.publicKeyHex], {
          encoding: "utf8",
        }).trim();
        if (pyHex) break;
      } catch {
        // try next interpreter name
      }
    }
    if (!pyHex) {
      throw new Error("Neither python3 nor python interpreter found in PATH");
    }

    expect(tsBlob.blobHex.toLowerCase()).toBe(`0x${pyHex.toLowerCase()}`);

    // Integrity check accepts exact blob and rejects 1-byte tampered blob
    expect(
      verifyPkBlobMatchesPublicKey(kp.publicKey, tsBlob.blob, kp.seed).valid
    ).toBe(true);
    const tamperedBlob = new Uint8Array(tsBlob.blob);
    tamperedBlob[128]! ^= 0x01;
    expect(verifyPkBlobMatchesPublicKey(kp.publicKey, tamperedBlob).valid).toBe(
      false
    );
  });
});

describe("@qapitum/crypto: Canonical 320-byte authorization encoding & replay bindings", () => {
  const baseInput = {
    chainId: 46630n,
    vault: "0x1111111111111111111111111111111111111111" as const,
    action: QapitumAuthAction.WITHDRAW_ASSETS,
    strategyAddress: "0xBeEff033F34C046626B8D0A041844C5d1A5409dd" as const,
    protocolFeeBps: 0,
    targetAddress: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" as const,
    primaryAmount: 250_000_000n, // 250 USDG
    recipient: "0x2222222222222222222222222222222222222222" as const,
    minOutput: 249_500_000n,
    nonce: 7n,
    deadline: 1_900_000_000n,
    relayerFeeCap: 100_000n,
    designatedRelayer: "0x3333333333333333333333333333333333333333" as const,
  };

  it("encodes, signs, and strictly decodes all bound fields without ambiguity", () => {
    const kp = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    const signed = signVaultAuthorization(baseInput, kp.secretKey);

    expect(signed.message.length).toBe(CANONICAL_AUTH_MESSAGE_BYTES);
    expect(
      verifyPqSignature(signed.signature, signed.message, kp.publicKey, "ML-DSA-44")
    ).toBe(true);

    const decoded = decodeCanonicalAuthorization(signed.message);
    expect(decoded.chainId).toBe(46630n);
    expect(decoded.vault).toBe(baseInput.vault);
    expect(decoded.action).toBe(QapitumAuthAction.WITHDRAW_ASSETS);
    expect(decoded.strategyAddress).toBe(baseInput.strategyAddress);
    expect(decoded.protocolFeeBps).toBe(0);
    expect(decoded.targetAddress).toBe(baseInput.targetAddress);
    expect(decoded.primaryAmount).toBe(250_000_000n);
    expect(decoded.recipient).toBe(baseInput.recipient);
    expect(decoded.minOutput).toBe(249_500_000n);
    expect(decoded.nonce).toBe(7n);
    expect(decoded.deadline).toBe(1_900_000_000n);
    expect(decoded.relayerFeeCap).toBe(100_000n);
    expect(decoded.designatedRelayer).toBe(baseInput.designatedRelayer);

    // Modifying any field invalidates signature verification against the modified payload
    for (const override of [
      { chainId: 4663n },
      { vault: "0x4444444444444444444444444444444444444444" as const },
      { action: QapitumAuthAction.REDEEM_SHARES },
      { strategyAddress: "0x6666666666666666666666666666666666666666" as const },
      { protocolFeeBps: 1000 },
      { targetAddress: "0x7777777777777777777777777777777777777777" as const },
      { primaryAmount: 250_000_001n },
      { recipient: "0x5555555555555555555555555555555555555555" as const },
      { minOutput: 240_000_000n },
      { nonce: 8n },
      { deadline: 1_900_000_001n },
      { relayerFeeCap: 200_000n },
      { designatedRelayer: "0x0000000000000000000000000000000000000000" as const },
    ]) {
      const tamperedBytes = encodeCanonicalAuthorization({
        ...baseInput,
        ...override,
      });
      expect(
        verifyPqSignature(signed.signature, tamperedBytes, kp.publicKey, "ML-DSA-44")
      ).toBe(false);
    }

    // Dirty high-padding byte in an address word is rejected by strict decoder
    const dirtyPadding = new Uint8Array(signed.message);
    dirtyPadding[64] = 1; // high byte of vault address word
    expect(() => decodeCanonicalAuthorization(dirtyPadding)).toThrow(/padding/);
  });
});

describe("@qapitum/crypto: AES-256-GCM + Argon2id encrypted recovery & ML-KEM-768 device transfer", () => {
  it("encrypts and restores backups with Argon2id + AES-256-GCM and rejects wrong passphrases or tampered metadata", async () => {
    const kp = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    const passphrase = "correct-horse-post-quantum-vault-99";

    await expect(createEncryptedBackup(kp, "short", "test")).rejects.toThrow(
      /at least 12 characters/
    );

    const backup = await createEncryptedBackup(kp, passphrase, "test");
    expect(backup.cipher.ciphertextHex).not.toContain(
      bytesToHex(kp.seed).slice(2)
    );

    const restored = await restoreEncryptedBackup(backup, passphrase);
    expect(restored.publicKeyHex).toBe(kp.publicKeyHex);
    expect(restored.fingerprint).toBe(kp.fingerprint);
    expect(bytesToHex(restored.secretKey)).toBe(bytesToHex(kp.secretKey));

    // Wrong password fails
    await expect(
      restoreEncryptedBackup(backup, "wrong-horse-post-quantum-vault-00")
    ).rejects.toThrow(/decryption failed/);

    // Tampered metadata AAD fails GCM tag check
    const tamperedHeader = {
      ...backup,
      createdAt: "2099-01-01T00:00:00.000Z",
    };
    await expect(restoreEncryptedBackup(tamperedHeader, passphrase)).rejects.toThrow(
      /decryption failed/
    );
  });

  it("transfers keys securely via ML-KEM-768 + ML-DSA authenticated envelope and rejects tampering", () => {
    const sender = generatePqKeyPair("ML-DSA-44", hexToBytes(SEED_HEX_1));
    const kemSeed = new Uint8Array(ML_KEM_768_SPECS.seedBytes).fill(0x42);
    const recipientKem = generateDeviceTransferKemKeyPair(kemSeed);
    expect(recipientKem.publicKey.length).toBe(ML_KEM_768_SPECS.publicKeyBytes);

    const envelope = createDeviceTransferEnvelope(sender, recipientKem.publicKey);
    const opened = openDeviceTransferEnvelope(
      envelope,
      recipientKem,
      sender.fingerprint
    );
    expect(opened.publicKeyHex).toBe(sender.publicKeyHex);
    expect(bytesToHex(opened.secretKey)).toBe(bytesToHex(sender.secretKey));

    // Tampered KEM ciphertext is caught by sender's ML-DSA transcript signature before decapsulation
    const badEnvelope = {
      ...envelope,
      kemCipherTextHex: `0x00${envelope.kemCipherTextHex.slice(4)}` as const,
    };
    expect(() =>
      openDeviceTransferEnvelope(badEnvelope, recipientKem, sender.fingerprint)
    ).toThrow(/invalid sender ML-DSA signature/);
  });
});
