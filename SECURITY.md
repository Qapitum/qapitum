# Security Policy & Post-Quantum Disclosure

## Pre-Audit Release Status

Qapitum `v0.1.0` is open-source engineering software verified through unit, fuzz, stateful invariant, live Robinhood Chain fork, PostgreSQL Row-Level Security (`PGlite`), and TypeScript-to-Solidity interoperability testing.

**Important:** Neither Qapitum's vault contracts nor the upstream Fireblocks Labs `MLDSA44Verifier` (`cca262b5`) have completed an external third-party security audit yet. Consequently:

1. Robinhood Chain Mainnet (`4663`) financial writes (vault deployments and USDG deposits) are **hard-disabled** across `@qapitum/config`, `@qapitum/sdk`, and `apps/web` (`evaluateReleaseGates({ environment: "mainnet" }).financialWritesPermitted === false`).
2. Do not deploy `QapitumVaultFactory` for production user funds until all release gates in `docs/security/threat-model-and-release-gates.md` are satisfied and signed off.

## Security Invariants

1. **No Classical Signature Withdrawal Path:** `QapitumVault` never accepts `msg.sender == OWNER` or `ecrecover` as sufficient authorization to withdraw assets, redeem shares, or rotate keys. Every exit must pass `PQVerifierAdapter.verifyAuthorization` using NIST FIPS 204 `ML-DSA-44`.
2. **Public-Key Registration Validation:** Every `20,545`-byte `pkBlob` registered during `createVault` or `rotatePqKey` is scanned onchain to ensure all `5,120` packed NTT `uint32` slots are strictly `< q` (`8,380,417`), paired with a live ML-DSA-44 Proof-of-Possession signature and `EXTCODEHASH` pinning.
3. **Non-Custodial Key Material:** Plaintext ML-DSA secret keys (`2,560` bytes), 32-byte seeds, and recovery passphrases must never leave the client device or be logged.

## Reporting a Vulnerability

Please **do not** open public GitHub issues for suspected vulnerabilities in smart contracts, lattice arithmetic, canonical binary encoding, or Row-Level Security policies.

Report findings privately to `security@qapitum.tech` with:
- Affected component (`contracts/`, `packages/crypto/`, `packages/sdk/`, `supabase/`, or `apps/web/`)
- Minimal reproduction test (`forge test` or `vitest` snippet)
- Impact assessment (fund loss, signature forgery, accounting drift, griefing, or RLS bypass)

We aim to acknowledge reports within 48 hours and publish coordinated advisories once fixes are verified.
