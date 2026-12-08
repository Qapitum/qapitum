import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.QAPITUM_E2E_URL ?? "http://127.0.0.1:4173";
const OUT_DIR =
  process.env.QAPITUM_FRAMES_DIR ?? path.resolve(process.cwd(), "test-results/screenshots/review");
const ROUTES = (process.env.QAPITUM_FRAME_ROUTES ?? "/,/protocol,/security,/transparency").split(",");
const WIDTH = Number(process.env.QAPITUM_FRAME_WIDTH ?? 1440);
const HEIGHT = Number(process.env.QAPITUM_FRAME_HEIGHT ?? 900);

fs.mkdirSync(OUT_DIR, { recursive: true });

async function launch() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ headless: true, channel });
    } catch {
      // try next installed channel
    }
  }
  return chromium.launch({ headless: true });
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });

for (const route of ROUTES) {
  await page.goto(`${BASE_URL}${route}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(1600);
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const slug = route === "/" ? "home" : route.replace(/\//g, "-").replace(/^-/, "");
  let i = 0;
  for (let y = 0; y < total; y += HEIGHT - 60) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(OUT_DIR, `${slug}-${WIDTH}-${String(i).padStart(2, "0")}.png`) });
    i += 1;
  }
  console.log(`${route}: ${i} frames, ${total}px`);
}

await browser.close();
