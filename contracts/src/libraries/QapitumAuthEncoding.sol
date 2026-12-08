// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title QapitumAuthEncoding
/// @notice Deterministic 320-byte (10 x 32-byte word) canonical binary authorization encoder
///         for post-quantum vault operations. Never parses untrusted JSON or variable-length text.
library QapitumAuthEncoding {
    /// @dev ASCII "QAPITUM_PQ_AUTH_V1_MLDSA44" (26 bytes) || 0x0000000000 (5 bytes) || 0x01 (version 1)
    bytes32 internal constant DOMAIN_TAG_V1 =
        0x5141504954554d5f50515f415554485f56315f4d4c4453413434000000000001;

    uint256 internal constant CANONICAL_MESSAGE_LENGTH = 320;

    uint8 internal constant ACTION_WITHDRAW_ASSETS = 1;
    uint8 internal constant ACTION_REDEEM_SHARES = 2;
    uint8 internal constant ACTION_ROTATE_PQ_KEY = 3;
    uint8 internal constant ACTION_ENROLL_VAULT = 4;

    struct AuthPayload {
        uint256 chainId;
        address vault;
        uint8 action;
        address strategyAddress;
        uint16 protocolFeeBps;
        address targetAddress;
        uint256 primaryAmount;
        address recipient;
        uint256 minOutput;
        uint64 nonce;
        uint64 deadline;
        uint128 relayerFeeCap;
        address designatedRelayer;
    }

    /// @notice Encodes an authorization payload into the exact 320-byte canonical binary message
    ///         expected by the Qapitum cryptographic SDK and `MLDSA44Verifier`.
    /// @dev Word 3 packs `(uint256(protocolFeeBps) << 168) | (uint256(uint160(strategyAddress)) << 8) | uint256(action)`
    ///      so every signature explicitly commits to the operation, exact external strategy vault, and protocol fee bound.
    function encode(AuthPayload memory p) internal pure returns (bytes memory message) {
        bytes32 packedActionStrategyFee = bytes32(
            (uint256(p.protocolFeeBps) << 168)
                | (uint256(uint160(p.strategyAddress)) << 8)
                | uint256(p.action)
        );

        bytes32 packedMeta = bytes32(
            (uint256(p.nonce) << 192) | (uint256(p.deadline) << 128) | uint256(p.relayerFeeCap)
        );

        message = abi.encodePacked(
            DOMAIN_TAG_V1,
            p.chainId,
            bytes32(uint256(uint160(p.vault))),
            packedActionStrategyFee,
            bytes32(uint256(uint160(p.targetAddress))),
            p.primaryAmount,
            bytes32(uint256(uint160(p.recipient))),
            p.minOutput,
            packedMeta,
            bytes32(uint256(uint160(p.designatedRelayer)))
        );
    }
}
