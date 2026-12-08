import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";
import { createPublicClient, defineChain, http, parseAbi } from "viem";

const BASE_URL = process.env.QAPITUM_E2E_URL ?? "http://127.0.0.1:4173";
const ANVIL_PORT = 18549;
const ANVIL_RPC = `http://127.0.0.1:${ANVIL_PORT}`;
const SCREENSHOT_DIR =
  process.env.QAPITUM_SCREENSHOT_DIR ?? path.resolve(process.cwd(), "test-results/screenshots");

const DEPLOYER_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const USER_ADDRESS = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const EXIT_RECIPIENT = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

function resolveAnvilBinary() {
  const winCandidate = path.join(os.homedir(), ".foundry", "bin", "anvil.exe");
  if (fs.existsSync(winCandidate)) return winCandidate;
  const unixCandidate = path.join(os.homedir(), ".foundry", "bin", "anvil");
  if (fs.existsSync(unixCandidate)) return unixCandidate;
  return "anvil";
}

async function launchSystemChromium() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ headless: true, channel });
    } catch {
      // try next channel
    }
  }
  return await chromium.launch({ headless: true });
}

async function main() {
  const anvilChain = defineChain({
    id: 31337,
    name: "Anvil Local",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [ANVIL_RPC] } }
  });

  const publicClient = createPublicClient({
    chain: anvilChain,
    transport: http(ANVIL_RPC)
  });

  // 1. Start live Anvil EVM node
  const anvilProc = spawn(
    resolveAnvilBinary(),
    ["--port", String(ANVIL_PORT), "--chain-id", "31337", "--silent"],
    { stdio: "ignore" }
  );

  try {
    for (let i = 0; i < 40; i++) {
      try {
        await publicClient.getBlockNumber();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 150));
      }
    }

    // 2. Deploy Qapitum protocol contracts onto Anvil using standalone CLI
    const cliOutRaw = execFileSync(
      process.platform === "win32" ? "pnpm.cmd" : "pnpm",
      ["--silent", "cli", "deploy-local", "--rpc", ANVIL_RPC, "--private-key", DEPLOYER_PK],
      { encoding: "utf8", shell: process.platform === "win32" }
    );
    const jsonStart = cliOutRaw.indexOf("{");
    const deployData = JSON.parse(cliOutRaw.slice(jsonStart));
    const { vaultFactory, verifierAdapter, asset, morphoVault } = deployData.contracts;
    console.log("Deployed Qapitum stack on Anvil:", deployData.contracts);

    const blockAfterDeploy = await publicClient.getBlockNumber();

    // 3. Launch Chromium with explicitly labeled Mocked EIP-6963 Anvil Wallet provider
    const browser = await launchSystemChromium();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 920 },
      deviceScaleFactor: 2
    });

    await context.addInitScript(
      ({ rpcUrl, account, factoryAddress, verifierAddress, assetAddress, morphoVaultAddress }) => {
        window.__QAPITUM_FAST_KDF__ = true;
        window.__QAPITUM_DEPLOYMENT_OVERRIDE__ = {
          chainId: 31337,
          rpcUrl,
          factoryAddress,
          verifierAddress,
          assetAddress,
          morphoVaultAddress
        };

        let activeChainHex = "0x7a69"; // 31337
        let connected = false;
        let writeOrSignCalls = 0;
        const listeners = {};
        window.__QAPITUM_MOCK_PROVIDER_STATS__ = () => ({ writeOrSignCalls, connected });

        const emit = (ev, payload) => {
          for (const fn of listeners[ev] || []) {
            try {
              fn(payload);
            } catch {
              // ignore listener error
            }
          }
        };

        const provider = {
          isMetaMask: true,
          isQapitumMockedAnvilProvider: true,
          on(ev, fn) {
            listeners[ev] = listeners[ev] || [];
            listeners[ev].push(fn);
            return provider;
          },
          removeListener(ev, fn) {
            listeners[ev] = (listeners[ev] || []).filter((x) => x !== fn);
            return provider;
          },
          async request({ method, params = [] }) {
            if (
              method === "eth_sendTransaction" ||
              method === "eth_sendRawTransaction" ||
              method === "personal_sign" ||
              method.startsWith("eth_sign")
            ) {
              writeOrSignCalls += 1;
            }
            if (method === "eth_requestAccounts") {
              connected = true;
              emit("accountsChanged", [account]);
              return [account];
            }
            if (method === "eth_accounts") {
              return connected ? [account] : [];
            }
            if (method === "eth_chainId") {
              return activeChainHex;
            }
            if (method === "net_version") {
              return String(parseInt(activeChainHex, 16));
            }
            if (method === "wallet_switchEthereumChain") {
              activeChainHex = params[0]?.chainId || "0x7a69";
              emit("chainChanged", activeChainHex);
              return null;
            }
            if (method === "wallet_addEthereumChain") {
              activeChainHex = params[0]?.chainId || "0x7a69";
              emit("chainChanged", activeChainHex);
              return null;
            }

            const res = await fetch(rpcUrl, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ jsonrpc: "2.0", id: Date.now(), method, params })
            });
            const data = await res.json();
            if (data.error) {
              const err = new Error(data.error.message || "RPC Error");
              err.code = data.error.code;
              throw err;
            }
            return data.result;
          }
        };

        window.ethereum = provider;

        const info = {
          uuid: "00000000-0000-4000-8000-000000031337",
          name: "Mocked Anvil Wallet (EIP-6963)",
          icon: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32'><rect width='32' height='32' rx='6' fill='%23304f93'/></svg>",
          rdns: "dev.qapitum.mocked-anvil"
        };

        const announce = () => {
          window.dispatchEvent(
            new CustomEvent("eip6963:announceProvider", {
              detail: Object.freeze({ info, provider })
            })
          );
        };

        window.addEventListener("eip6963:requestProvider", announce);
        announce();
      },
      {
        rpcUrl: ANVIL_RPC,
        account: USER_ADDRESS,
        factoryAddress: vaultFactory,
        verifierAddress: verifierAdapter,
        assetAddress: asset,
        morphoVaultAddress: morphoVault
      }
    );

    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Accept downloads silently for encrypted backup JSON
    page.on("download", (dl) => void dl.cancel());

    // Step 1: Enter /app from Home CTA "Start earning"
    await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
    await page.getByRole("link", { name: /Start earning/i }).first().click();
    await page.waitForURL(/\/app\/?$/);

    // Step 2: Connect EIP-6963 Wallet and verify zero unsolicited transactions
    await page.getByRole("button", { name: /^Connect Wallet$/i }).first().click();
    await page.waitForSelector("text=Mocked Anvil Wallet (EIP-6963)");
    await page.getByRole("button", { name: /Mocked Anvil Wallet/i }).click();
    await page.waitForSelector("text=1. Wallet Connected");

    const userNonceAfterConnect = await publicClient.getTransactionCount({
      address: USER_ADDRESS
    });
    const providerStatsAfterConnect = await page.evaluate(() =>
      window.__QAPITUM_MOCK_PROVIDER_STATS__()
    );
    if (userNonceAfterConnect !== 0 || providerStatsAfterConnect.writeOrSignCalls !== 0) {
      throw new Error(
        `Connecting wallet unexpectedly triggered write/sign! nonce=${userNonceAfterConnect}, stats=${JSON.stringify(providerStatsAfterConnect)}`
      );
    }

    // Step 3: Activate local ML-DSA-44 keypair
    await page.getByRole("button", { name: /Activate Post-Quantum Key/i }).click();
    await page.waitForSelector("text=2. PQ Key Active in Memory");

    // Step 4: Seal Encrypted Backup + Verify zero plaintext secretKey/seed in localStorage
    const passphrase = "qapitum-anvil-e2e-passphrase-2026!";
    await page.getByPlaceholder("Passphrase (min 12 chars)").fill(passphrase);
    await page.getByRole("button", { name: /Encrypt & Save Backup/i }).click();
    await page.waitForSelector("text=Verify Backup Restore");

    const storageAudit = await page.evaluate(() => {
      const raw = window.localStorage.getItem("qapitum.encrypted_backups.v1") || "";
      return {
        hasEncrypted: raw.includes("AES-256-GCM") && raw.includes("Argon2id"),
        leaksSecretKey: raw.includes("secretKey") || raw.includes('"seed"')
      };
    });
    if (!storageAudit.hasEncrypted || storageAudit.leaksSecretKey) {
      throw new Error(`Browser key storage policy violated: ${JSON.stringify(storageAudit)}`);
    }

    // Complete mandatory restore verification check
    await page.getByPlaceholder("Re-enter backup passphrase to verify").fill(passphrase);
    await page.getByRole("button", { name: /Verify Backup Restore/i }).click();
    await page.waitForSelector("text=3. Backup Restore Verified");

    // Step 5: Deploy Personal QapitumVault Onchain (deployPkBlob + createVault)
    await page.getByRole("button", { name: /Deploy Personal QapitumVault/i }).click();
    await page.waitForSelector("text=4. Personal Vault Active", { timeout: 30_000 });
    await page.waitForSelector("text=Local PQ Key Verified Against Vault");
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "07-app-onchain-vault-deployed.png"),
      fullPage: false
    });

    // Discover deployed vault address from factory onchain
    const vaults = await publicClient.readContract({
      address: vaultFactory,
      abi: parseAbi(["function getVaultsByOwner(address owner) view returns (address[])"]),
      functionName: "getVaultsByOwner",
      args: [USER_ADDRESS]
    });
    if (vaults.length !== 1) {
      throw new Error(`Expected 1 deployed vault for user, found ${vaults.length}`);
    }
    const deployedVault = vaults[0];

    // Step 6: Mint 5,000 test USDG & Deposit into Personal Vault Onchain
    await page.getByRole("link", { name: /Deposit USDG/i }).first().click();
    await page.waitForURL(/\/app\/deposit\/?$/);
    await page.getByRole("button", { name: /Mint 5,000 Test USDG/i }).click();
    await page.waitForSelector("text=Minted 5,000 test USDG", { timeout: 15_000 });

    await page.getByRole("button", { name: /Approve Exact Amount & Supply USDG Onchain/i }).click();
    await page.waitForSelector("text=Confirmed onchain deposit of 5,000.00 USDG", {
      timeout: 20_000
    });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "08-app-onchain-deposited.png"),
      fullPage: false
    });

    // Verify onchain: external Morpho shares belong strictly to QapitumVault and resting allowance is 0
    const [vaultShares, userShares, restingAllowance] = await Promise.all([
      publicClient.readContract({
        address: morphoVault,
        abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
        functionName: "balanceOf",
        args: [deployedVault]
      }),
      publicClient.readContract({
        address: morphoVault,
        abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
        functionName: "balanceOf",
        args: [USER_ADDRESS]
      }),
      publicClient.readContract({
        address: asset,
        abi: parseAbi(["function allowance(address,address) view returns (uint256)"]),
        functionName: "allowance",
        args: [USER_ADDRESS, deployedVault]
      })
    ]);

    if (vaultShares === 0n || userShares !== 0n || restingAllowance !== 0n) {
      throw new Error(
        `Unexpected share/allowance state: vaultShares=${vaultShares}, userShares=${userShares}, allowance=${restingAllowance}`
      );
    }

    // Step 7: Lock PQ key in memory -> verify Read-Only mode -> Unlock & Sign Onchain Exit
    await page.getByRole("link", { name: /Overview/i }).first().click();
    await page.waitForURL(/\/app\/?$/);
    await page.getByRole("button", { name: /PQ Key Unlocked/i }).click();
    await page.waitForSelector("text=Read-Only Vault Mode");

    await page.getByRole("link", { name: /PQ Withdraw/i }).first().click();
    await page.waitForURL(/\/app\/withdraw\/?$/);
    await page.waitForSelector("text=Unlock Matching ML-DSA-44 Signing Key");
    await page.getByPlaceholder("Enter backup passphrase").fill(passphrase);
    await page.getByRole("button", { name: /Unlock Signing Key/i }).click();
    await page.waitForSelector("text=Sign ML-DSA-44 & Broadcast Onchain Exit");

    await page.locator("#withdraw-amount").fill("1250");
    await page.locator("#withdraw-recipient").fill(EXIT_RECIPIENT);
    await page.getByRole("button", { name: /Sign ML-DSA-44 & Broadcast Onchain Exit/i }).click();
    await page.waitForSelector("text=Onchain ML-DSA-44 withdrawal confirmed", { timeout: 25_000 });
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, "09-app-onchain-withdrawn.png"),
      fullPage: false
    });

    // Verify onchain recipient received 1,250 USDG
    const recipientBal = await publicClient.readContract({
      address: asset,
      abi: parseAbi(["function balanceOf(address) view returns (uint256)"]),
      functionName: "balanceOf",
      args: [EXIT_RECIPIENT]
    });
    if (recipientBal < 1_249_999_990n || recipientBal > 1_250_000_010n) {
      throw new Error(`Unexpected recipient USDG balance: ${recipientBal.toString()}`);
    }

    // Step 8: Check Activity Log shows live onchain Deposited + Withdrawn events
    await page.getByRole("link", { name: /Activity Log/i }).first().click();
    await page.waitForURL(/\/app\/activity\/?$/);
    await page.waitForSelector("text=ML-DSA-44 authorized withdrawal");

    await browser.close();

    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors during wallet Anvil E2E: ${pageErrors.join("; ")}`);
    }

    console.log(
      "Playwright Mocked EIP-6963 Wallet + Live Anvil Onchain E2E completed cleanly:",
      JSON.stringify({
        deployedVault,
        vaultShares: vaultShares.toString(),
        recipientUsdgReceived: recipientBal.toString()
      })
    );
  } finally {
    if (!anvilProc.killed) anvilProc.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
