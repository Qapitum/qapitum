import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.QAPITUM_E2E_URL ?? "http://127.0.0.1:3044";
const SCREENSHOT_DIR =
  process.env.QAPITUM_SCREENSHOT_DIR ?? path.resolve(process.cwd(), "test-results/screenshots");

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

async function launchSystemChromium() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ headless: true, channel });
    } catch {
      // try next installed channel
    }
  }
  return await chromium.launch({ headless: true });
}

async function main() {
  const browser = await launchSystemChromium();
  const context = await browser.newContext({
    viewport: { width: 1440, height: 920 },
    deviceScaleFactor: 2
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("pageerror", (err) => {
    pageErrors.push(err.message);
  });

  // 1. Home page: verify v2 positioning copy + Start earning CTA + zero horizontal overflow
  await page.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Post-quantum yield infrastructure");
  await page.waitForSelector("text=Start earning");
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "01-home-desktop.png"),
    fullPage: false
  });

  const overflowDesktop = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  if (overflowDesktop) {
    throw new Error("Horizontal overflow detected on desktop home page");
  }

  // 2. Protocol page: verify Authorization vs Yield separation + Disposable Signature Verifier
  await page.goto(`${BASE_URL}/protocol`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Separation of Authorization and Yield Mechanics");
  await page.getByRole("button", { name: /Sign & Verify Valid Payload/i }).click();
  await page.waitForSelector("text=FIPS 204 Verification Passed");
  await page.getByRole("button", { name: /Test 1-Bit Tamper Rejection/i }).click();
  await page.waitForSelector("text=Tampered Signature Rejected");

  // 3. Earn App (Demo mode): Generate ML-DSA-44 keypair, check Strategies, deposit 5,000 USDG, accrue +10% yield
  await page.goto(`${BASE_URL}/app`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Generate Local ML-DSA-44 Key/i }).click();
  await page.waitForSelector("text=Cryptographic Vault Binding");

  await page.getByRole("link", { name: /Strategies/i }).first().click();
  await page.waitForURL(/\/app\/strategies\/?$/);
  await page.waitForSelector("text=Supported Yield Strategies");

  await page.getByRole("link", { name: /Deposit USDG/i }).first().click();
  await page.waitForURL(/\/app\/deposit\/?$/);
  await page.getByRole("button", { name: /Supply Demo USDG to Personal Vault/i }).click();
  await page.waitForSelector("text=Supplied 5,000.00 simulated USDG");

  await page.getByRole("link", { name: /Overview/i }).first().click();
  await page.waitForURL(/\/app\/?$/);
  await page.getByRole("button", { name: /Accrue \+10\.00% Yield/i }).click();
  await page.waitForSelector("text=$5,500.00");
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "02-app-vault-overview.png"),
    fullPage: false
  });

  // 4. Withdraw page: test 1-bit tamper rejection, then execute genuine ML-DSA-44 withdrawal
  await page.getByRole("link", { name: /PQ Withdraw/i }).first().click();
  await page.waitForURL(/\/app\/withdraw\/?$/);
  await page.getByRole("button", { name: /Test 1-Bit Tamper Rejection/i }).click();
  await page.waitForSelector("text=Adversarial Test Passed");
  await page.getByRole("button", { name: /Sign ML-DSA-44 & Withdraw Demo USDG/i }).click();
  await page.waitForSelector("text=ML-DSA-44 signature (2,420 B) verified");
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "03-app-pq-withdraw.png"),
    fullPage: false
  });

  // 5. Cryptography Lab: execute real in-browser FIPS 204 & FIPS 203 benchmarks
  await page.goto(`${BASE_URL}/lab`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: /Run Browser Benchmark/i }).click();
  await page.waitForSelector("text=FIPS 204 Verification Passed");
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "04-cryptography-lab.png"),
    fullPage: false
  });

  // 6. Transparency Hub
  await page.goto(`${BASE_URL}/transparency`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1000);
  await page.screenshot({
    path: path.join(SCREENSHOT_DIR, "05-transparency-gates.png"),
    fullPage: false
  });

  // 7. Mobile responsiveness verification (390x844)
  const mobilePage = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2
  });
  await mobilePage.goto(`${BASE_URL}/`, { waitUntil: "networkidle" });
  await mobilePage.waitForTimeout(1000);
  const overflowMobile = await mobilePage.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 2
  );
  if (overflowMobile) {
    throw new Error("Horizontal overflow detected on mobile 390px viewport");
  }
  await mobilePage.screenshot({
    path: path.join(SCREENSHOT_DIR, "06-home-mobile.png"),
    fullPage: false
  });

  await browser.close();

  if (pageErrors.length > 0) {
    throw new Error(`Uncaught page errors: ${pageErrors.join("; ")}`);
  }

  console.log("Playwright Demo & Public Pages E2E + 6 high-DPI screenshots completed cleanly.");
  if (consoleErrors.length > 0) {
    console.warn("Non-fatal console error logs:", consoleErrors);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
