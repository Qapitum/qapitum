// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IPQVerifierAdapter {
    function ALGORITHM_ID() external pure returns (uint8);
    function MLDSA44_VERIFIER() external view returns (address);
    function F1600_HELPER() external view returns (address);

    function validatePkBlobForRegistration(address pkBlob, bytes32 expectedCodehash)
        external
        view
        returns (bytes32 trDigest);

    function verifyAuthorization(
        address pkBlob,
        bytes32 expectedCodehash,
        bytes calldata canonicalMessage,
        bytes calldata signature
    ) external view returns (bool accepted);
}
