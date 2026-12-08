# ML-DSA-44 Cryptographic & Canonical Encoding Specification

## 1. Parameter Selection (`NIST FIPS 204`)

Qapitum standardizes on **ML-DSA-44** (NIST Security Category 2) for onchain vault custody because its runtime verifier fits cleanly inside the EIP-170 `24,576`-byte contract limit (`24,032` bytes) and executes full lattice verification in ~`1.35M` verifier gas (`1,570,637` gas total including Morpho redemption and ERC-20 transfers).

| Property | ML-DSA-44 (Onchain Default) | ML-DSA-65 (SDK Offchain Tier) |
| :--- | :--- | :--- |
| Modulus `q` | `8,380,417` (`2^23 - 2^13 + 1`) | `8,380,417` |
| Matrix dimensions `(k, l)` | `(4, 4)` | `(6, 5)` |
| Raw public key | `1,312` bytes | `1,952` bytes |
| Secret key | `2,560` bytes | `4,032` bytes |
| Signature | `2,420` bytes | `3,309` bytes |
| Onchain NTT `pkBlob` | `20,545` bytes | N/A |

## 2. Layout of the `20,545`-Byte `pkBlob`

To avoid recomputing `ExpandA(rho)` (`SHAKE128` rejection sampling) and `NTT(2^13 * t1)` on every withdrawal, `prepareMlDsa44PkBlob` produces the exact byte layout expected by `MLDSA44Verifier`:

- `Byte [0]`: `0x00` (`STOP` opcode prefix satisfying EIP-3541 so the data contract cannot be executed directly)
- `Bytes [1..65)`: `tr = SHAKE256(pk, 64)` (`64` bytes)
- `Bytes [65..4161)`: `t1_hat = NTT(t1 * 2^13 mod q)` (`4` polynomials x `1,024` bytes, packed 8 `uint32` slots per 256-bit word LSB-first)
- `Bytes [4161..20545)`: `A_hat = ExpandA(rho)` (`16` polynomials row-major x `1,024` bytes)

## 3. Canonical `320`-Byte Binary Authorization Message

Qapitum never signs JSON or human-readable strings for vault exits. Every authorization is exactly `10` x `32`-byte EVM words (`320` bytes):

- `Word 0`: `QAPITUM_PQ_AUTH_V1_MLDSA44\0\0\0\0\0\x01` (`32` bytes)
- `Word 1`: `uint256 chainId`
- `Word 2`: `address vault` (left-padded with `12` zero bytes; non-zero dirty upper bytes revert)
- `Word 3`: `(uint16 protocolFeeBps << 168) | (uint160 strategyAddress << 8) | uint8 action` (`1 = WITHDRAW_ASSETS`, `2 = REDEEM_SHARES`, `3 = ROTATE_PQ_KEY`, `4 = ENROLL_VAULT`; 9 high zero bytes strictly enforced)
- `Word 4`: `address targetAddress` (USDG asset, new `pkBlob`, or factory)
- `Word 5`: `uint256 primaryAmount` (gross assets, shares, or `uint256(codehash)`)
- `Word 6`: `address recipient`
- `Word 7`: `uint256 minOutput` (minimum net USDG after protocol + relayer fees)
- `Word 8`: `(uint64 nonce << 192) | (uint64 deadline << 128) | uint128 relayerFeeCap`
- `Word 9`: `address designatedRelayer` (`0x0` allows permissionless relay)
