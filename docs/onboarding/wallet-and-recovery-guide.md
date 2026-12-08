# Wallet Support Matrix, Onboarding & Independent CLI Exit Guide

## 1. Wallet Support Matrix

Qapitum separates **EVM transaction funding/submission** (classical `secp256k1` wallet) from **vault exit authorization** (local NIST FIPS 204 `ML-DSA-44` lattice key).

| Wallet / Transport | Discovery Mechanism | Verification Status | Notes |
| :--- | :--- | :--- | :--- |
| Browser Extensions (MetaMask, Rabby, Rainbow, Coinbase Extension, Brave) | EIP-6963 (`multiInjectedProviderDiscovery: true` in `wagmi@3.7.11`) | Implemented; verified end-to-end in Chromium via mocked EIP-6963 provider against live Anvil (`31337`) | Connecting never triggers automatic token approvals, signatures, or deployments. |
| Standard Injected `window.ethereum` | EIP-1193 (`injected({ shimDisconnect: true })`) | Implemented; verified against live Anvil (`31337`) | Used automatically when EIP-6963 multi-provider announcements are absent. |
| Mobile Wallets via WalletConnect QR | Optional (`NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` + `@walletconnect/ethereum-provider`) | Unconfigured in offline/airgapped build; UI displays explicit configuration state | Set `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` and install `@walletconnect/ethereum-provider` to enable mobile QR pairing. |
| Standalone Recovery CLI (`pnpm cli`) | Direct JSON-RPC (`viem` HTTP transport + any EVM gas-payer private key) | Verified end-to-end against live Anvil (`31337`) including third-party gas-payer exit | Works with zero website, zero browser extension, and zero Supabase dependency. |

## 2. Browser Key Storage Policy

1. **Zero Plaintext Persistence:** Plaintext `ML-DSA-44` `secretKey` (`2,560` B) and `seed` (`32` B) exist strictly inside volatile JavaScript memory during an unlocked session. Calling `Zeroize & Lock Key in Memory` overwrites both byte arrays (`zeroizeBytes`) and drops the reference.
2. **Encrypted-Only Envelopes (`qapitum.encrypted_backups.v1`):** Browser `localStorage` stores only `EncryptedRecoveryBackupV1` envelopes (`Argon2id` key derivation + authenticated `AES-256-GCM` ciphertext with header AAD) alongside public `pkBlobCodehash` metadata and `restoreVerifiedAt` timestamps.
3. **Mandatory Restore Check Before First Deposit:** Both `QapitumAppContext` and the `/app` UI block the first funded onchain deposit until the user completes a local passphrase decryption verification check (`verifyBackupRestoreCheck`).
4. **Read-Only Vault Discovery:** When a returning user connects their EVM wallet on a fresh browser (or inspects a vault address manually), `QapitumVaultFactory.getVaultsByOwner` discovers deployed vaults and renders **Read-Only Vault Mode** until the matching encrypted backup is unlocked and verified against `vault.pkBlobCodehash` and runtime bytecode.

## 3. Standalone CLI Independent Exit Guide

Even if `qapitum.tech` is offline, Supabase is unreachable, and your original funding EVM wallet (`OWNER`) is lost or compromised, you can exit your `QapitumVault` independently from any terminal:

### Prerequisites

- Node.js `>= 20` and `pnpm >= 9`
- Your `qapitum-mldsa44-backup-*.json` encrypted backup file and passphrase
- Any EVM RPC endpoint for the chain (`http://127.0.0.1:8545` or `https://rpc.testnet.chain.robinhood.com`)
- Any EVM private key holding enough native ETH to pay ~`1.57M` gas (does **not** need to be `OWNER`)

### Step-by-Step Commands

```bash
# 1. Discover vaults registered to your original owner address (if unknown)
pnpm cli discover --factory 0xFactoryAddress --owner 0xOriginalOwnerAddress --rpc https://rpc.testnet.chain.robinhood.com

# 2. Inspect live vault balances, cost basis, shares, and next authorization nonce
pnpm cli status --vault 0xYourVaultAddress --rpc https://rpc.testnet.chain.robinhood.com

# 3. Verify your encrypted backup file decrypts cleanly and matches the vault's onchain pkBlobCodehash
pnpm cli verify-backup --backup ./qapitum-mldsa44-backup.json --passphrase "your-passphrase" \
  --vault 0xYourVaultAddress --rpc https://rpc.testnet.chain.robinhood.com

# 4. Sign and broadcast a post-quantum withdrawal to your chosen recipient address
pnpm cli withdraw --vault 0xYourVaultAddress --amount 1000 --recipient 0xSafeDestinationAddress \
  --backup ./qapitum-mldsa44-backup.json --passphrase "your-passphrase" \
  --rpc https://rpc.testnet.chain.robinhood.com --private-key 0xAnyGasPayerPrivateKey
```

> **Post-Exit Custody Notice:** Once USDG is withdrawn to a standard `secp256k1` EOA destination (`0xSafeDestinationAddress`), those tokens are governed by the destination wallet's classical signature scheme and are no longer protected by Qapitum's post-quantum authorization gate.

## 4. Deploying on Local Anvil or Robinhood Chain Testnet (`46630`)

### Local Anvil (`31337`)

```bash
anvil --chain-id 31337
pnpm cli deploy-local --rpc http://127.0.0.1:8545 --private-key 0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80
```

Paste the resulting `vaultFactory` address and RPC URL into `/app` -> `Connect Wallet` -> `Configure Local / Testnet RPC & Factory Endpoint`.

### Robinhood Chain Testnet (`46630`)

Public testnet deployment requires an externally funded `DEPLOYER_PRIVATE_KEY` holding Robinhood Chain Testnet ETH (`https://rpc.testnet.chain.robinhood.com`, Chain ID `46630`):

```bash
cd contracts
forge script script/DeployQapitum.s.sol:DeployQapitum \
  --rpc-url https://rpc.testnet.chain.robinhood.com \
  --broadcast --verify
```

Record the verified addresses in `deployments/robinhood-testnet.json` and `.env.local` (`NEXT_PUBLIC_TESTNET_FACTORY_ADDRESS`).
