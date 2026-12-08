# Qapitum System Architecture Overview

## 1. Design Philosophy

Qapitum separates **deposit routing**, **yield generation**, and **exit custody** into composable, non-upgradeable contracts without administrative key overrides:

1. **`QapitumVaultFactory`:** Deterministic `CREATE2` deployer for per-user `QapitumVault` instances and `20,545`-byte `SSTORE2`-style NTT public-key data contracts (`pkBlob`). Enforces canonical `< q` NTT slot validation and a live ML-DSA-44 Proof-of-Possession signature (`ENROLL_VAULT`, `nonce = 0`) at creation.
2. **`QapitumVault`:** Isolated single-owner contract holding Morpho VaultV2 shares. Does not issue transferable ERC-20 wrapper shares, preventing classical `permit` or `transferFrom` phishing drains.
3. **`PQVerifierAdapter`:** Stateless adapter pinning the `MLDSA44Verifier` address and validating `EXTCODEHASH` of each vault's `pkBlob` prior to invoking pure FIPS 204 verification (`ctx = ""`).
4. **`MorphoAdapter`:** Stateless ERC-4626 `VaultV2` adapter executing exact-share/exact-asset deposits and redemptions against Morpho's Steakhouse USDG vault (`0xBeEff033F34C046626B8D0A041844C5d1A5409dd`) with residual sweep guards.

## 2. End-to-End Lifecycle

1. **Client KeyGen (`@qapitum/crypto`):** Browser generates 32 bytes of CSPRNG entropy (`xi`), derives `(pk, sk)` via NIST FIPS 204 `ML-DSA-44`, verifies centred-lift non-degeneracy (`>= 512` of `1,024` `t1` coefficients exceed `GAMMA2`), and precomputes the `20,545`-byte NTT `pkBlob`.
2. **Encrypted Recovery:** User seals `(xi || sk)` locally with `Argon2id` + `AES-256-GCM` and completes a local passphrase restore verification check before making the first funded deposit. Plaintext secret keys exist only in volatile session memory.
3. **Vault Enrollment:** User calls `deployPkBlob` (`5.00M` gas) followed by `createVault` (`4.14M` gas, `0 bps` default pre-audit fee) with an enrollment signature committing to the exact strategy and fee rate.
4. **USDG Supply:** Owner deposits USDG (`218.9k` gas) using exact single-operation ERC-20 allowances (never unlimited `maxUint256`). Principal is added 1:1 to `costBasisAssets` with zero entry fee, and Morpho ERC-4626 shares remain locked inside the personal `QapitumVault`.
5. **Post-Quantum Exit:** User signs the `320`-byte canonical binary payload (`WITHDRAW_ASSETS` or `REDEEM_SHARES`) locally via the web app or standalone CLI (`pnpm cli withdraw`). Anyone (the user or an independent gas-paying wallet/relayer) can broadcast the signed payload (`1.57M` gas); `QapitumVault` verifies the ML-DSA-44 signature onchain, redeems Morpho shares, deducts `0%` default fee (`<= 10%` immutable cap strictly on net positive realized yield above high-water cost basis), and transfers USDG to the signed `recipient`.
