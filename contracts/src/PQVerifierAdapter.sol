// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IMLDSAVerifier} from "./vendor/mldsa/IMLDSAVerifier.sol";
import {IPQVerifierAdapter} from "./interfaces/IPQVerifierAdapter.sol";
import {QapitumAuthEncoding} from "./libraries/QapitumAuthEncoding.sol";

/// @title PQVerifierAdapter
/// @notice Immutable fail-closed adapter around the NIST FIPS 204 ML-DSA-44 verifier.
/// @dev Enforces key-blob codehash pinning, exact size checks, EIP-3541 prefix validation,
///      canonical (< q) packed coefficient bounds at registration, and Keccak-f[1600] helper pinning.
contract PQVerifierAdapter is IPQVerifierAdapter {
    uint8 public constant override ALGORITHM_ID = 1; // ML-DSA-44 (FIPS 204)
    uint256 public constant PK_BLOB_BYTES = 20_545;
    uint256 public constant SIGNATURE_BYTES = 2_420;
    uint256 public constant MLDSA_Q = 8_380_417;

    /// @dev Pinned runtime codehash of helpers/f1600_170.hex (21,622 bytes)
    bytes32 public constant F1600_CODEHASH =
        0x4afb4435879cdf8e50474c7aab2bc3a679caed432550ad6dba64f509309a817b;

    address public immutable override MLDSA44_VERIFIER;
    address public immutable override F1600_HELPER;

    error InvalidVerifierContract();
    error InvalidHelperCodehash();
    error InvalidPkBlobAddress();
    error InvalidPkBlobSize(uint256 actualSize);
    error InvalidPkBlobCodehash(bytes32 actual, bytes32 expected);
    error InvalidPkBlobPrefix(uint8 prefixByte);
    error NonCanonicalPkBlobCoefficient(uint256 wordIndex, uint256 laneIndex, uint256 value);
    error DegenerateZeroT1HatBlob();

    constructor(address mldsa44Verifier, address f1600Helper) {
        if (mldsa44Verifier == address(0) || mldsa44Verifier.code.length == 0) {
            revert InvalidVerifierContract();
        }
        if (f1600Helper == address(0) || f1600Helper.codehash != F1600_CODEHASH) {
            revert InvalidHelperCodehash();
        }
        MLDSA44_VERIFIER = mldsa44Verifier;
        F1600_HELPER = f1600Helper;
    }

    /// @inheritdoc IPQVerifierAdapter
    function validatePkBlobForRegistration(address pkBlob, bytes32 expectedCodehash)
        external
        view
        override
        returns (bytes32 trDigest)
    {
        if (pkBlob == address(0) || expectedCodehash == bytes32(0)) {
            revert InvalidPkBlobAddress();
        }
        uint256 codeLen = pkBlob.code.length;
        if (codeLen != PK_BLOB_BYTES) {
            revert InvalidPkBlobSize(codeLen);
        }
        bytes32 actualHash = pkBlob.codehash;
        if (actualHash != expectedCodehash) {
            revert InvalidPkBlobCodehash(actualHash, expectedCodehash);
        }

        bytes memory blob = pkBlob.code;
        uint8 prefix = uint8(blob[0]);
        if (prefix != 0x00) {
            revert InvalidPkBlobPrefix(prefix);
        }

        // Compute keccak256(tr) over bytes [1..65) for key-identity indexing
        assembly ("memory-safe") {
            trDigest := keccak256(add(blob, 33), 64)
        }

        // Enforce SAFETY.md section 3.1(4): every 32-bit packed coefficient in t1hat (128 words)
        // and Ahat (512 words) must be strictly canonical (< q = 8,380,417).
        // Also reject identically zero t1hat blobs onchain as defense in depth.
        uint256 t1OrAccumulator = 0;
        for (uint256 w = 0; w < 640; ++w) {
            uint256 wordVal;
            uint256 byteOffset = 65 + (w << 5);
            assembly ("memory-safe") {
                wordVal := mload(add(add(blob, 32), byteOffset))
            }
            if (w < 128) {
                t1OrAccumulator |= wordVal;
            }
            for (uint256 s = 0; s < 8; ++s) {
                uint256 coeff = (wordVal >> (s << 5)) & 0xffffffff;
                if (coeff >= MLDSA_Q) {
                    revert NonCanonicalPkBlobCoefficient(w, s, coeff);
                }
            }
        }

        if (t1OrAccumulator == 0) {
            revert DegenerateZeroT1HatBlob();
        }
    }

    /// @inheritdoc IPQVerifierAdapter
    function verifyAuthorization(
        address pkBlob,
        bytes32 expectedCodehash,
        bytes calldata canonicalMessage,
        bytes calldata signature
    ) external view override returns (bool accepted) {
        // Fail closed on every invariant
        if (F1600_HELPER.codehash != F1600_CODEHASH) return false;
        if (pkBlob == address(0) || expectedCodehash == bytes32(0)) return false;
        if (pkBlob.code.length != PK_BLOB_BYTES) return false;
        if (pkBlob.codehash != expectedCodehash) return false;
        if (canonicalMessage.length != QapitumAuthEncoding.CANONICAL_MESSAGE_LENGTH) return false;
        if (signature.length != SIGNATURE_BYTES) return false;

        try IMLDSAVerifier(MLDSA44_VERIFIER).verify(pkBlob, canonicalMessage, signature) returns (
            bool ok
        ) {
            return ok;
        } catch {
            return false;
        }
    }
}
