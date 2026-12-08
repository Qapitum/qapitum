# Contributing to Qapitum

Contributions improving smart-contract formal verification, post-quantum lattice test vectors, gas efficiency, accessibility, and documentation are welcome.

## Development Workflow

1. Clone the repository and install dependencies with `pnpm install`.
2. Make changes on a dedicated feature branch (`feat/...`, `fix/...`, `security/...`).
3. Ensure every check passes locally before opening a pull request:
   - `node scripts/check-copy-hygiene.mjs`
   - `pnpm -r typecheck`
   - `pnpm --filter @qapitum/crypto test`
   - `pnpm --filter @qapitum/sdk test`
   - `pnpm test:supabase`
   - `cd contracts && forge test`
   - `pnpm test:interop`
   - `pnpm --filter @qapitum/web build`

## Engineering & Style Rules

- **Strict Cryptographic Separation:** Never derive post-quantum keys from deterministic `secp256k1` wallet signatures, never sign JSON strings for vault authorizations (use the fixed `320`-byte canonical binary format), and never weaken `Argon2id` KDF bounds.
- **Brand Casing & Copy Hygiene:** Always write brand and project names in Title Case (`Qapitum`, `Robinhood Chain`, `Morpho`, `Supabase`, `Fireblocks Labs`), never in ALL CAPS. Avoid em-dashes, en-dashes as sentence separators, and double-hyphens in prose.
- **Truthful Telemetry:** Never hardcode fabricated TVL, APY, deployment addresses, or audit badges.
