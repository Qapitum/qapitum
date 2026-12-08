# Robinhood Chain & Morpho VaultV2 Integration Notes

## 1. Verified Network Endpoints

- **Robinhood Chain Mainnet:** Chain ID `4663`, RPC `https://rpc.mainnet.chain.robinhood.com`, Blockscout Explorer `https://robinhoodchain.blockscout.com`
- **Robinhood Chain Testnet:** Chain ID `46630`, RPC `https://rpc.testnet.chain.robinhood.com`, Explorer `https://explorer.testnet.chain.robinhood.com`

## 2. Verified Mainnet External Contracts (`Chain ID 4663`)

| Contract | Address | Key Verified Properties |
| :--- | :--- | :--- |
| Global Dollar (`USDG`) | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | `6` decimals, verified ERC-20 proxy |
| Wrapped Ether (`WETH`) | `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73` | `18` decimals |
| Morpho Blue Singleton | `0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010` | Core lending singleton holding USDG liquidity |
| Steakhouse USDG (`steakUSDG`) | `0xBeEff033F34C046626B8D0A041844C5d1A5409dd` | Morpho `VaultV2`, `18` share decimals |

## 3. Crucial Morpho `VaultV2` Engineering Nuance

During live RPC inspection and Foundry fork verification (`RobinhoodMainnetFork.t.sol`), we confirmed an important Morpho `VaultV2` specification detail:

- `VaultV2.maxDeposit(receiver)`, `maxMint(receiver)`, `maxWithdraw(owner)`, and `maxRedeem(owner)` intentionally return `0` by Morpho `VaultV2` specification rather than `type(uint256).max`.
- All four access-control gates (`receiveSharesGate`, `sendSharesGate`, `receiveAssetsGate`, `sendAssetsGate`) on `0xBeEff033F34C046626B8D0A041844C5d1A5409dd` are `0x0000000000000000000000000000000000000000` (100% permissionless for smart-contract vaults).
- Therefore, `MorphoAdapter` never gates deposits or redemptions on `maxDeposit() > 0`; instead it executes `deposit(assets, vault)` / `redeem(shares, receiver, adapter)` directly and enforces strict post-condition share/asset balance deltas onchain.
