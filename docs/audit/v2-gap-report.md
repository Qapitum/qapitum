# Repository Gap Audit (Yield Expansion v2)

## 1. Baseline Test and Build Evidence (Pre-Change)

Executed against the repository state prior to v2 implementation changes:

- `pnpm lint` (`node scripts/check-copy-hygiene.mjs && pnpm -r typecheck`): **Passed** (0 copy hygiene violations, 5/5 TypeScript packages clean).
- `pnpm test` (`vitest run`): **Passed** (4 test files, 14 tests passing: `@qapitum/crypto` 7 tests, `@qapitum/sdk` 4 tests, `supabase/tests/rls.test.ts` 2 PGlite RLS/reorg tests, `tests/interoperability/mldsa-evm-interop.test.ts` 1 live Anvil EVM interoperability test).
- `forge test` (`contracts/`): **Passed** (3 suites, 10 tests passing, including `QapitumAccountingInvariantTest` with 48 runs / 960 calls / 0 reverts and `RobinhoodMainnetForkTest`).

## 2. Custody, Ownership, and Privilege Trace

- **Underlying USDG (`ASSET`) and ERC-4626 Shares (`MORPHO_VAULT`):**
  - During `QapitumVault.deposit(assets, minSharesOut)`, USDG moves from `msg.sender` into `QapitumVault`, is approved to `MorphoAdapter` for the exact `actualIn` amount, and immediately reset to `0`.
  - `MorphoAdapter.supplyAssets` calls `IERC4626(MORPHO_VAULT).deposit(actualIn, msg.sender)` where `msg.sender` is the user's `QapitumVault`, then resets its temporary allowance to `0`.
  - All external ERC-4626 shares reside at `MORPHO_VAULT.balanceOf(address(QapitumVault))`. Neither the user's EOA (`OWNER`), `MorphoAdapter`, `QapitumVaultFactory`, nor any team address holds resting shares or persistent allowances.
- **Redemption, Share Transfer, Key Rotation, and Upgrade Authority:**
  - `QapitumVault` is non-upgradeable, contains no `delegatecall` or arbitrary call target, issues no transferable wrapper shares, and exposes no admin rescue or pause bypass.
  - `OWNER` (the classical ECDSA funding wallet) cannot withdraw, transfer shares, or rotate keys on its own.
  - `withdrawAssets`, `redeemShares`, and `rotatePqKey` all call `_validateAndConsumeAuth`, which verifies a 2,420-byte NIST FIPS 204 ML-DSA-44 signature onchain via `PQVerifierAdapter` against the immutable `pkBlob` and `pkBlobCodehash` pinned in the vault.
  - When `designatedRelayer == address(0)`, any EVM account with native gas can submit a valid ML-DSA-44 signed withdrawal (`msg.sender` pays gas while proceeds go strictly to the signed `recipient`).
- **Signature Algorithm, Enrollment, Verifier, and Message Encoding:**
  - Algorithm: Pure NIST FIPS 204 `ML-DSA-44` with empty context string (`ctx = ""`, forming `M' = 0x00 || 0x00 || M` inside `MLDSA44Verifier`), signed client-side via `@noble/post-quantum@0.7.1`.
  - Verifier: `fireblocks-labs/evm-ml-dsa-verifier` pinned at commit `cca262b537a5ac2ee55efb427e5c61de0308e566` (MIT, research reference, unaudited), wrapped by `PQVerifierAdapter` which pins `F1600_CODEHASH`, checks `pkBlob` length (`20,545` bytes) and `EXTCODEHASH`, and verifies all 5,120 NTT coefficients are `< q = 8,380,417` and `t1Hat != 0` at enrollment and rotation.
  - Enrollment: `QapitumVaultFactory.createVault` predicts the deterministic `CREATE2` address and verifies an `ACTION_ENROLL_VAULT` signature at `nonce = 0` before deploying the vault with `nonce = 1`.

## 3. Component Classification Matrix

| Component | Path | Status | Evidence and Identified v2 Gaps |
| :--- | :--- | :--- | :--- |
| `QapitumVault` & `QapitumVaultFactory` | `contracts/src/QapitumVault.sol`, `QapitumVaultFactory.sol` | **Working (needs minor encoding hardening)** | Non-custodial share ownership, exact zeroed allowances, high-water loss carryforward, and onchain ML-DSA-44 checks work. **Gap:** `QapitumAuthEncoding` Word 3 currently encodes only `uint8 action`, leaving 248 bits unused instead of explicitly committing `strategyAddress` (`MORPHO_VAULT`) and `protocolFeeBps` (`FEE_BPS`) inside the 320-byte signed payload as required by v2 Section 5. |
| `PQVerifierAdapter` & `MorphoAdapter` | `contracts/src/PQVerifierAdapter.sol`, `MorphoAdapter.sol` | **Working** | Canonical coefficient checks, `F1600_CODEHASH` pinning, and stateless Morpho VaultV2 compatibility (`maxDeposit == 0` safe) verified in Foundry and Anvil tests. |
| `@qapitum/crypto` | `packages/crypto/src/*` | **Working** | Pure FIPS 204 ML-DSA-44 keygen/sign/verify, Fireblocks bit-identical `pkBlob` builder, centred-lift `t1` check, Argon2id + AES-256-GCM backups, and Web Worker handler work. Needs Word 3 `strategyAddress` + `protocolFeeBps` fields added to `encoding.ts`. |
| `@qapitum/sdk` | `packages/sdk/src/*` | **Partial** | `QapitumVaultClient` only has `readVaultOnchain`, `signEnrollment`, and `signWithdrawal`. **Gaps:** Missing transaction execution helpers (`deployPkBlob`, `createVault`, `deposit`, `withdrawAssets`, `redeemShares`, `rotatePqKey`, event discovery), missing share-redemption/rotation builders, `DemoVaultState` defaults to `feeBps: 1000` instead of `0` (disabled pre-audit), and **missing standalone CLI** (`packages/sdk/src/cli.ts`) for website-independent recovery and exits. |
| Wallet Connectivity & Onboarding | `apps/web/src/context/QapitumAppContext.tsx`, `apps/web/src/app/app/*` | **Mock / Missing (P0 Blocker)** | `wagmi@3.7.11` and `@tanstack/react-query@5.76.1` are installed in `apps/web/package.json` but **never initialized or connected**. `QapitumAppContext.tsx` hardcodes `DEFAULT_DEMO_OWNER` and only drives `DeterministicDemoVaultEngine`. **Gaps:** Needs real `WagmiProvider` + EIP-6963 injected discovery + optional WalletConnect/Reown connector, network switch/add flow (`31337` Local EVM, `46630` Robinhood Testnet, `4663` Mainnet read-only), onchain vault discovery + manual vault lookup + read-only mode when local key is absent, encrypted-only local storage policy, mandatory backup restore verification before first funded onchain deposit, gas estimation, exact ERC-20 approval + deposit + PQ-signed withdrawal transactions, and real transaction lifecycle states. |
| Supported Strategies & `/protocol` Evidence | `apps/web/src/app/protocol/page.tsx`, `apps/web/src/app/page.tsx` | **Partial** | Homepage follows the approved Mercury-inspired design. **Gaps:** Hero CTA/supporting copy needs v2 alignment (`Start earning`, `Post-quantum yield infrastructure`), `/protocol` needs explicit Qapitum-authorization vs Morpho-yield separation, an Evidence section, and a disposable-key live signature/tamper demo, and `/app` needs a real single-strategy catalog panel backed by live reads without fabricated strategies. |
| Supabase Schema & Edge Functions | `supabase/migrations/*`, `supabase/functions/*` | **Partial** | Core RLS schema and `relayer-submit` gate work locally in PGlite. **Gap:** `supabase/functions/siwe-auth/index.ts` checks `Nonce:` substring and ECDSA signature but lacks domain, chain ID, expiration timestamp, and nonce-replay validation. |
| Onchain Deployments & External Credentials | `.env.example`, `packages/config/src/index.ts` | **Unverified / Blocked on External Secrets** | Robinhood Chain Mainnet (`4663`) external contracts (`USDG` `0x5fc5...d168`, `Steakhouse USDG` `0xBeEf...09dd`) are verified onchain. Qapitum contracts are **not yet deployed** to Robinhood Testnet (`46630`) because `DEPLOYER_PRIVATE_KEY` (funded with Robinhood Testnet ETH) and `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` are not present in the local environment. Local EVM (`31337` Anvil) deployment and full transaction execution can be verified end-to-end locally. |
