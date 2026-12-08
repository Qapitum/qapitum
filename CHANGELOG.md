# Changelog

All notable changes to Qapitum are documented in this file.

## [0.1.0] - 2026-12-07

### Added
- **`@qapitum/crypto`:** Implemented NIST FIPS 204 `ML-DSA-44` and `ML-DSA-65` key generation, signing, and verification, bit-identical `20,545`-byte NTT `pkBlob` preparation, centred-lift `t1` non-degeneracy checks, deterministic `320`-byte canonical binary authorization encoding, `Argon2id` + `AES-256-GCM` encrypted recovery backups, `ML-KEM-768` device transfer envelopes, and Web Worker isolation.
- **`contracts/`:** Implemented `QapitumVaultFactory`, `QapitumVault`, `PQVerifierAdapter`, and `MorphoAdapter` on Solidity `0.8.28` (`cancun` EVM) with pinned Fireblocks Labs `MLDSA44Verifier` (`cca262b5`), share-proportional `Ceil` principal tracking, high-water `lossCarryforwardAssets`, and an immutable `10%` ceiling on positive realized yield.
- **Verification Suites:** Added Foundry unit, adversarial, fuzz, stateful invariant (`960` calls), live Robinhood Chain (`4663`) Morpho `Steakhouse USDG` fork roundtrip, live TypeScript-to-Anvil EVM interoperability tests, and `PGlite` PostgreSQL Row-Level Security + chain-reorg idempotency tests.
- **`@qapitum/sdk` & `supabase/`:** Added non-custodial 11-table PostgreSQL schema with `FORCE ROW LEVEL SECURITY`, 5 Deno Edge Functions, live Robinhood Chain Morpho telemetry reader, and `DeterministicDemoVaultEngine`.
- **`@qapitum/ui` & `apps/web`:** Built optical Liquid Glass design system, CAD-reconstructed 3D glass sculpture, marketing site, 5-route Earn vault application, interactive Post-Quantum Cryptography Lab (`/lab`), and Transparency hub (`/transparency`).
