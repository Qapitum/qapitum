# Threat Model & Mainnet Release Gates

## 1. Adversary Capabilities Modeled

1. **Compromised Classical Wallet (`secp256k1` Private Key Theft):**
   - *Capability:* Attacker controls `OWNER` ECDSA private key via malware, clipboard hijacking, phishing, or future `Shor's algorithm` recovery from public keys onchain.
   - *Mitigation:* `QapitumVault` exposes zero `OWNER`-only withdrawal, share transfer, or key-reset functions. Without the independent ML-DSA-44 secret key, vault principal and accrued yield remain locked against theft.
2. **Malicious Relayer or Compromised Backend (`Supabase` / Edge Functions):**
   - *Capability:* Attacker intercepts signed withdrawal requests, replays SIWE challenges, or compromises offchain database/relayer infrastructure.
   - *Mitigation:* Recipient, USDG asset, exact Morpho strategy address (`MORPHO_VAULT`), protocol fee rate (`FEE_BPS`), vault address, chain ID, slippage floor (`minOutput`), relayer fee cap, nonce, and deadline are all bound inside the `320`-byte ML-DSA-44 signed message. Plaintext keys never enter browser `localStorage` or Supabase; backups are authenticated `AES-256-GCM` envelopes derived via `Argon2id`. `siwe-auth` enforces EIP-4361 domain allowlists, chain ID matching, `<= 24h` TTL bounds, and single-use `siwe_nonce` replay rejection.
3. **Malformed NTT Public-Key Registration Attack:**
   - *Capability:* Attacker attempts to deploy a crafted `20,545`-byte `pkBlob` with out-of-range coefficients (`>= q`) or all-zero degenerate `t1` polynomials to weaken verification.
   - *Mitigation:* `PQVerifierAdapter.verifyCanonicalPkBlob` scans all `5,120` `uint32` slots onchain (`< 8,380,417`), `@qapitum/crypto` enforces centred-lift `t1` non-degeneracy, and `QapitumVaultFactory` requires a live ML-DSA-44 Proof-of-Possession signature during `createVault`.

## 2. Mandatory Mainnet Release Gates (`evaluateReleaseGates`)

Mainnet financial writes on Robinhood Chain (`4663`) are blocked in code until every gate below transitions to `true`:

- [x] External USDG & Morpho `Steakhouse USDG` (`VaultV2`) live RPC & fork verification complete
- [x] TypeScript (`@noble/post-quantum`) <-> Solidity (`MLDSA44Verifier`) EVM interoperability verified
- [x] Stateful invariant testing of share-proportional cost basis & high-water loss carryforward passing
- [ ] Independent third-party smart-contract security audit of `contracts/src/`
- [ ] Independent cryptographic audit of `MLDSA44Verifier` Yul/Solidity assembly & `pkBlob` checks
- [ ] Verified mainnet deployment & multi-party fee-recipient configuration signoff
