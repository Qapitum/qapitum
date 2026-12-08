import { hexToBytes, type Hex } from "viem";
import { type PqAlgorithm } from "./constants.js";
import { signVaultAuthorization } from "./mldsa.js";
import { generatePqKeyPair } from "./mldsa.js";
import { prepareMlDsa44PkBlob } from "./pkblob.js";
import type { CanonicalAuthorizationInput } from "./encoding.js";

export type CryptoWorkerRequest =
  | { id: string; type: "GENERATE_KEYPAIR"; algorithm: PqAlgorithm }
  | { id: string; type: "PREPARE_PK_BLOB"; publicKeyHex: Hex; seedHex?: Hex }
  | {
      id: string;
      type: "SIGN_AUTHORIZATION";
      input: CanonicalAuthorizationInput;
      secretKeyHex: Hex;
    };

export type CryptoWorkerResponse =
  | { id: string; ok: true; result: unknown }
  | { id: string; ok: false; error: string };

/**
 * Executes a crypto worker request directly (used both inside a Web Worker context
 * and as a safe deterministic fallback in environments without Web Workers).
 */
export async function handleCryptoWorkerRequest(
  req: CryptoWorkerRequest
): Promise<CryptoWorkerResponse> {
  try {
    if (req.type === "GENERATE_KEYPAIR") {
      const kp = generatePqKeyPair(req.algorithm);
      return {
        id: req.id,
        ok: true,
        result: {
          algorithm: kp.algorithm,
          seedHex: `0x${Buffer.from(kp.seed).toString("hex")}`,
          publicKeyHex: kp.publicKeyHex,
          secretKeyHex: `0x${Buffer.from(kp.secretKey).toString("hex")}`,
          fingerprint: kp.fingerprint,
          trHex: kp.trHex,
        },
      };
    }

    if (req.type === "PREPARE_PK_BLOB") {
      const pk = hexToBytes(req.publicKeyHex);
      const seed = req.seedHex ? hexToBytes(req.seedHex) : undefined;
      const prepared = prepareMlDsa44PkBlob(pk, seed);
      return {
        id: req.id,
        ok: true,
        result: {
          blobHex: prepared.blobHex,
          codehash: prepared.codehash,
          trHex: prepared.trHex,
          publicKeyFingerprint: prepared.publicKeyFingerprint,
          seedVerified: prepared.seedVerified,
        },
      };
    }

    if (req.type === "SIGN_AUTHORIZATION") {
      const sk = hexToBytes(req.secretKeyHex);
      const signed = signVaultAuthorization(req.input, sk);
      sk.fill(0);
      return {
        id: req.id,
        ok: true,
        result: {
          messageHex: signed.messageHex,
          messageDigest: signed.messageDigest,
          signatureHex: signed.signatureHex,
          algorithm: signed.algorithm,
        },
      };
    }

    return { id: (req as { id: string }).id, ok: false, error: "Unknown worker command" };
  } catch (err) {
    return {
      id: req.id,
      ok: false,
      error: err instanceof Error ? err.message : "Crypto worker execution error",
    };
  }
}

// Attach Web Worker listener when loaded inside a dedicated browser Worker scope
declare const self: {
  onmessage?: ((ev: MessageEvent<CryptoWorkerRequest>) => void) | null;
  postMessage?: (msg: CryptoWorkerResponse) => void;
};

if (
  typeof self !== "undefined" &&
  typeof self.postMessage === "function" &&
  typeof globalThis.window === "undefined"
) {
  self.onmessage = async (ev: MessageEvent<CryptoWorkerRequest>) => {
    const res = await handleCryptoWorkerRequest(ev.data);
    self.postMessage?.(res);
  };
}
