# Qapitum

**Non-Custodial Post-Quantum USDG Yield Infrastructure for Robinhood Chain**

[Website](https://qapitum.tech) · [Protocol Spec](https://qapitum.tech/protocol/) · [Security Model](https://qapitum.tech/security/) · [Transparency](https://qapitum.tech/transparency/) · [X (@qapitum)](https://x.com/qapitum)

Qapitum (`qapitum.tech`) deploys isolated, non-upgradeable personal smart-contract vaults (`QapitumVault`) that supply USDG into Morpho VaultV2 markets on Robinhood Chain while enforcing mandatory onchain **NIST FIPS 204 ML-DSA-44** lattice signature verification on every withdrawal, share redemption, and post-quantum key rotation.

Even if a user's classical `secp256k1` ECDSA wallet private key is compromised through phishing, malware, or a future quantum adversary, vault assets cannot exit without a valid 2,420-byte ML-DSA-44 signature verified onchain against the vault's pinned 20,545-byte NTT public-key blob (`EXTCODEHASH`).

## Key Architectural Properties

- **Mandatory Onchain ML-DSA-44 Verification:** Integrates `MLDSA44Verifier` (`24,032` B runtime bytecode, Cancun EVM) from Fireblocks Labs (`cca262b5`) behind `PQVerifierAdapter`, enforcing `< q` canonical NTT coefficient verification, centred-lift non-degeneracy checks, and `EXTCODEHASH` pinning.
- **Zero Administrative Custody:** Personal vaults deployed via `CREATE2` (`QapitumVaultFactory`) contain no proxy upgrade hooks, no admin pause/seizure functions, and no ECDSA owner withdrawal bypass.
- **Permissionless Morpho VaultV2 Routing:** Supplies USDG (`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`, 6 decimals) into Morpho's Steakhouse USDG (`0xBeEff033F34C046626B8D0A041844C5d1A5409dd`, 18-decimal `VaultV2`) on Robinhood Chain (`4663`).
- **0% Principal Fee & 3% Realized-Yield Burn:** Direct ERC-4626 staking and all principal deposits/withdrawals incur **0.00% fee**. Personal `QapitumVault` contracts apply **`3.00%` (`300 bps`)** strictly on net positive realized gains above high-water principal (`lossCarryforwardAssets`) and burn it directly to `0x000000000000000000000000000000000000dEaD` (immutably capped at `MAX_FEE_BPS = 1000`).
- **Encrypted-Only Client Custody & Standalone CLI Exit:** Independent 32-byte CSPRNG ML-DSA seeds are encrypted locally using `Argon2id` + `AES-256-GCM` (`@qapitum/crypto`) without ever persisting plaintext keys to browser storage. Users can verify backups and execute independent post-quantum exits directly from any gas-paying EVM account via `pnpm cli withdraw` with zero website or Supabase dependency.
- **Live Robinhood Chain Mainnet Suite:** Both direct USDG staking and personal post-quantum vaults (`QapitumVaultFactory` at `0x1C6A7ABb4CfD08304823fa3A4cBC350fe773e0D7`) run live on Robinhood Chain Mainnet (`4663`).

## Deployed Contracts on Robinhood Chain Mainnet (`4663`)

| Contract | Address | Role |
| :--- | :--- | :--- |
| `QapitumVaultFactory` | [`0x1C6A7ABb4CfD08304823fa3A4cBC350fe773e0D7`](https://robinhoodchain.blockscout.com/address/0x1C6A7ABb4CfD08304823fa3A4cBC350fe773e0D7) | Deterministic `CREATE2` personal vault factory (`300 bps` burned to `0x...dEaD`) |
| `PQVerifierAdapter` | [`0x97FC22D7Acb42bE3183AAe82Cd3718598e774c08`](https://robinhoodchain.blockscout.com/address/0x97FC22D7Acb42bE3183AAe82Cd3718598e774c08) | `ML-DSA-44` `pkBlob` canonical bounds & signature adapter |
| `MLDSA44Verifier` | [`0xa6658B79059c29E65e504eb137D998e98f4560Db`](https://robinhoodchain.blockscout.com/address/0xa6658B79059c29E65e504eb137D998e98f4560Db) | Pinned NIST FIPS 204 Cancun EVM verifier (`24,032` B runtime) |
| `MorphoAdapter` | [`0x8aE137251BBF01BC762A7df8fc48C359B17Bc317`](https://robinhoodchain.blockscout.com/address/0x8aE137251BBF01BC762A7df8fc48C359B17Bc317) | Stateless Steakhouse USDG ERC-4626 adapter |
| `f1600Helper` | [`0xA4ED2f2902f7993592314BCFa7D9671FD446c21e`](https://robinhoodchain.blockscout.com/address/0xA4ED2f2902f7993592314BCFa7D9671FD446c21e) | Pinned `Keccak-f[1600]` helper (`21,622` B runtime) |
| `Yield Burn Sink` | [`0x000000000000000000000000000000000000dEaD`](https://robinhoodchain.blockscout.com/address/0x000000000000000000000000000000000000dEaD) | Canonical burn recipient for the `3.00%` (`300 bps`) realized-yield fee |

## Monorepo Layout

```text
qapitum/
├── apps/
│   └── web/                    # Next.js 15 web application, Earn vault app, Crypto Lab & Transparency hub
├── contracts/                  # Foundry Solidity 0.8.28 (Cancun EVM) smart-contract suite
│   ├── src/                    # QapitumVaultFactory, QapitumVault, PQVerifierAdapter, MorphoAdapter & MLDSA44Verifier
│   └── test/                   # Unit, adversarial, fuzz, stateful invariant & live Robinhood Chain fork tests
├── packages/
│   ├── config/                 # Chain definitions (4663, 46630, 31337), verified contract registry & release gates
│   ├── crypto/                 # FIPS 204 ML-DSA-44/65, 20,545 B pkBlob builder, Argon2id+AES-GCM & ML-KEM-768
│   ├── sdk/                    # Typed viem vault client, standalone CLI, live Morpho telemetry & demo engine
│   └── ui/                     # Qapitum brand geometry & solid Ink and Paper UI primitives
├── supabase/
│   ├── migrations/             # Strict RLS non-custodial schema (11 tables + reorg RPC)
│   ├── functions/              # Deno Edge Functions (siwe-auth, index-chain-events, sync-morpho-yield, etc.)
│   └── tests/                  # Real PostgreSQL (PGlite) RLS isolation & chain-reorg idempotency tests
├── tests/
│   └── interoperability/       # Live TypeScript (@noble/post-quantum) -> Anvil EVM MLDSA44Verifier E2E test
├── deployments/                # Truthful local, Robinhood Testnet, and Robinhood Mainnet deployment manifests
└── docs/                       # Architecture, ML-DSA-44 spec, threat model, Morpho integration & benchmarks
```

## Measured Cancun EVM Benchmarks (`solc 0.8.28`, `via_ir = true`)

| Contract / Operation | Runtime Bytecode / Payload | Measured Gas |
| :--- | :--- | :--- |
| `MLDSA44Verifier` deployment | `24,032` bytes (within 24,576 B EIP-170 limit) | `5,175,028` gas |
| `QapitumVaultFactory` deployment | `15,158` bytes | `3,309,991` gas |
| `QapitumVault` runtime | `9,643` bytes | `4,142,437` gas (incl. ML-DSA-44 enrollment PoP) |
| `deployPkBlob` (`20,545` B NTT key + `< q` scan) | `20,545` bytes | `5,002,809` gas |
| `deposit` (USDG -> Morpho VaultV2) | Standard ERC-20 + ERC-4626 call | `218,916` gas |
| `withdrawAssets` (Onchain ML-DSA-44 verify + redeem) | `320` B payload + `2,420` B sig | **`1,570,637` gas** |
| `rotatePqKey` (Onchain ML-DSA-44 verify + rebind) | `320` B payload + `2,420` B sig | `1,962,296` gas |

## Quickstart & Local Verification

### Prerequisites

- Node.js `>= 20` and `pnpm >= 9`
- Foundry (`forge`, `cast`, `anvil`) targeting Cancun EVM

### Install & Build

```bash
pnpm install
pnpm -r typecheck
pnpm --filter @qapitum/web build
```

### Run Complete Verification Suite

```bash
# 1. Post-quantum cryptography unit & deterministic vector suite (@qapitum/crypto)
pnpm --filter @qapitum/crypto test

# 2. SDK accounting, release gates & ML-DSA-44 demo engine suite (@qapitum/sdk)
pnpm --filter @qapitum/sdk test

# 3. Real PostgreSQL (PGlite) Supabase Row-Level Security & reorg suite
pnpm test:supabase

# 4. Foundry Solidity unit, fuzz, stateful invariant & Robinhood Chain fork tests
cd contracts && forge test -vv && cd ..

# 5. Live TypeScript -> Anvil EVM ML-DSA-44 interoperability roundtrip
pnpm test:interop
```

## Official Links

- Website: [https://qapitum.tech](https://qapitum.tech)
- GitHub: [https://github.com/Qapitum/qapitum](https://github.com/Qapitum/qapitum)
- X: [https://x.com/qapitum](https://x.com/qapitum)

## License

Released under the [MIT License](./LICENSE). Includes pinned vendor code from Fireblocks Labs `evm-ml-dsa-verifier` (`MIT`).
