import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = [
  "apps/web/src",
  "packages/ui/src",
  "docs",
  "README.md",
  "SECURITY.md",
  "CONTRIBUTING.md",
  "CHANGELOG.md"
];

// Brand names that must never appear in ALL CAPS in UI copy or documentation
// (Note: domain separation constant strings like QAPITUM_PQ_AUTH_V1_MLDSA44 or ABI identifiers are allowed)
const FORBIDDEN_ALL_CAPS_BRANDS = [
  /(?<![A-Z0-9_])QAPITUM(?![A-Z0-9_])/g,
  /(?<![A-Z0-9_])ROBINHOOD(?![A-Z0-9_])/g,
  /(?<![A-Z0-9_])MORPHO(?![A-Z0-9_])/g,
  /(?<![A-Z0-9_])SUPABASE(?![A-Z0-9_])/g,
  /(?<![A-Z0-9_])FIREBLOCKS(?![A-Z0-9_])/g
];

const EM_OR_EN_DASH = /[\u2014\u2013]/g;
// Prose double-hyphen surrounded by spaces (" -- ")
const PROSE_DOUBLE_HYPHEN = / -- /g;

function collectFiles(entryPath) {
  const full = path.join(ROOT, entryPath);
  if (!fs.existsSync(full)) return [];
  const stat = fs.statSync(full);
  if (stat.isFile()) return [full];
  const out = [];
  for (const item of fs.readdirSync(full)) {
    const child = path.join(entryPath, item);
    out.push(...collectFiles(child));
  }
  return out.filter((f) => /\.(tsx?|md|css)$/.test(f));
}

let violations = 0;

for (const target of SCAN_DIRS) {
  for (const file of collectFiles(target)) {
    const rel = path.relative(ROOT, file);
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);

    lines.forEach((line, idx) => {
      for (const rx of FORBIDDEN_ALL_CAPS_BRANDS) {
        rx.lastIndex = 0;
        if (rx.test(line)) {
          console.error(`[ALL-CAPS BRAND] ${rel}:${idx + 1}: ${line.trim()}`);
          violations++;
        }
      }
      EM_OR_EN_DASH.lastIndex = 0;
      if (EM_OR_EN_DASH.test(line)) {
        console.error(`[EM/EN DASH] ${rel}:${idx + 1}: ${line.trim()}`);
        violations++;
      }
      // Allow CLI flags like `--filter`, `--noEmit`, `--gas-report`, `--public`, CSS `--qp-*`, SQL `--` comments
      PROSE_DOUBLE_HYPHEN.lastIndex = 0;
      if (PROSE_DOUBLE_HYPHEN.test(line)) {
        console.error(`[PROSE DOUBLE-HYPHEN] ${rel}:${idx + 1}: ${line.trim()}`);
        violations++;
      }
    });
  }
}

if (violations > 0) {
  console.error(`\nCopy hygiene check failed with ${violations} violation(s).`);
  process.exit(1);
}

console.log("Copy hygiene check passed: zero ALL-CAPS brand names and zero forbidden dashes.");
