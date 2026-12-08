import fs from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";

const BASE_URL = process.env.QAPITUM_E2E_URL ?? "http://127.0.0.1:3044";
const OUT_DIR =
  process.env.QAPITUM_SCREENS_DIR ?? path.resolve(process.cwd(), "test-results/screenshots/v2");

const VIEWPORTS = [
  { name: "1440", width: 1440, height: 900 },
  { name: "1280", width: 1280, height: 800 },
  { name: "768", width: 768, height: 1024 },
  { name: "390", width: 390, height: 844 }
];

const ROUTES = [
  { name: "home", path: "/" },
  { name: "app", path: "/app" },
  { name: "protocol", path: "/protocol" },
  { name: "security", path: "/security" },
  { name: "transparency", path: "/transparency" }
];

fs.mkdirSync(OUT_DIR, { recursive: true });

async function launch() {
  for (const channel of ["msedge", "chrome"]) {
    try {
      return await chromium.launch({ headless: true, channel });
    } catch {
      // try next installed channel
    }
  }
  return await chromium.launch({ headless: true });
}

const browser = await launch();
const problems = [];

for (const vp of VIEWPORTS) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: 1,
    reducedMotion: "reduce"
  });
  const page = await context.newPage();
  for (const route of ROUTES) {
    await page.goto(`${BASE_URL}${route.path}`, { waitUntil: "networkidle" });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) problems.push(`${route.path} @${vp.width}: horizontal overflow ${overflow}px`);
    await page.screenshot({ path: path.join(OUT_DIR, `${route.name}-${vp.name}-fold.png`) });
    if (route.name === "home") {
      await page.screenshot({ path: path.join(OUT_DIR, `${route.name}-${vp.name}-full.png`), fullPage: true });
      await page.evaluate(() => window.scrollTo(0, Math.round(window.innerHeight * 0.55)));
      await page.waitForTimeout(450);
      await page.screenshot({ path: path.join(OUT_DIR, `${route.name}-${vp.name}-scrolled.png`) });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  }
  await context.close();
}

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`Captured ${VIEWPORTS.length * (ROUTES.length + 1)} screenshots into ${OUT_DIR}`);
