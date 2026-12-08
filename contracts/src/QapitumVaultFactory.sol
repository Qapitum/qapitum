// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IPQVerifierAdapter} from "./interfaces/IPQVerifierAdapter.sol";
import {IMorphoAdapter} from "./interfaces/IMorphoAdapter.sol";
import {QapitumVault} from "./QapitumVault.sol";
import {QapitumAuthEncoding} from "./libraries/QapitumAuthEncoding.sol";

/// @title QapitumVaultFactory
/// @notice Deploys deterministic, non-upgradeable personal Qapitum vaults via CREATE2.
/// @dev Prevents initialization front-running and unauthorized key rebinding by:
///        1. Committing all configuration parameters into the CREATE2 salt and constructor.
///        2. Validating the 20,545-byte ML-DSA-44 pkBlob codehash and canonical coefficients.
///        3. Requiring a valid onchain ML-DSA-44 enrollment signature (`ACTION_ENROLL_VAULT`, nonce 0)
///           bound to `(block.chainid, predictedVaultAddress, address(this), pkBlobCodehash, owner)`.
contract QapitumVaultFactory {
    uint256 public constant PK_BLOB_BYTES = 20_545;
    uint16 public constant MAX_FEE_BPS = 1_000;

    IPQVerifierAdapter public immutable VERIFIER_ADAPTER;
    IMorphoAdapter public immutable MORPHO_ADAPTER;
    address public immutable ASSET;
    address public immutable DEFAULT_FEE_RECIPIENT;
    uint16 public immutable DEFAULT_FEE_BPS;

    mapping(address => bool) public isQapitumVault;
    mapping(address => address[]) internal _vaultsByOwner;
    address[] internal _allVaults;

    event PkBlobDeployed(address indexed deployer, address indexed pkBlob, bytes32 codehash);

    event VaultCreated(
        address indexed owner,
        address indexed vault,
        address indexed pkBlob,
        bytes32 pkBlobCodehash,
        bytes32 trDigest,
        address feeRecipient,
        uint16 feeBps
    );

    error InvalidFactoryConfig();
    error InvalidPkBlobPayload();
    error PkBlobDeployFailed();
    error EnrollmentExpired(uint64 deadline, uint256 currentTimestamp);
    error InvalidEnrollmentSignature();

    constructor(
        address verifierAdapterAddress,
        address morphoAdapterAddress,
        address defaultFeeRecipient,
        uint16 defaultFeeBps
    ) {
        if (
            verifierAdapterAddress == address(0) ||
            morphoAdapterAddress == address(0) ||
            verifierAdapterAddress.code.length == 0 ||
            morphoAdapterAddress.code.length == 0
        ) {
            revert InvalidFactoryConfig();
        }
        if (defaultFeeBps > MAX_FEE_BPS) {
            revert InvalidFactoryConfig();
        }
        if (defaultFeeBps > 0 && defaultFeeRecipient == address(0)) {
            revert InvalidFactoryConfig();
        }

        VERIFIER_ADAPTER = IPQVerifierAdapter(verifierAdapterAddress);
        MORPHO_ADAPTER = IMorphoAdapter(morphoAdapterAddress);
        ASSET = IMorphoAdapter(morphoAdapterAddress).ASSET();
        DEFAULT_FEE_RECIPIENT = defaultFeeRecipient;
        DEFAULT_FEE_BPS = defaultFeeBps;
    }

    /// @notice Deploys a 20,545-byte prepared ML-DSA-44 public key blob as a standalone data contract
    ///         and validates its canonical structure immediately.
    function deployPkBlob(bytes calldata blobBytes) external returns (address pkBlobAddr, bytes32 codehash) {
        if (blobBytes.length != PK_BLOB_BYTES || blobBytes[0] != 0x00) {
            revert InvalidPkBlobPayload();
        }

        // 14-byte runtime-returning init stub: PUSH2 len; PUSH1 0x0e; PUSH1 0x00; CODECOPY; PUSH2 len; PUSH1 0x00; RETURN
        bytes memory initCode = abi.encodePacked(
            bytes1(0x61),
            uint16(PK_BLOB_BYTES),
            hex"600e600039",
            bytes1(0x61),
            uint16(PK_BLOB_BYTES),
            hex"6000f3",
            blobBytes
        );

        assembly ("memory-safe") {
            pkBlobAddr := create(0, add(initCode, 32), mload(initCode))
        }
        if (pkBlobAddr == address(0) || pkBlobAddr.code.length != PK_BLOB_BYTES) {
            revert PkBlobDeployFailed();
        }

        codehash = pkBlobAddr.codehash;
        VERIFIER_ADAPTER.validatePkBlobForRegistration(pkBlobAddr, codehash);

        emit PkBlobDeployed(msg.sender, pkBlobAddr, codehash);
    }

    /// @notice Predicts the deterministic CREATE2 address of a personal QapitumVault prior to deployment
    ///         so the user can sign the exact `ACTION_ENROLL_VAULT` authorization locally.
    function predictVaultAddress(
        address owner,
        address pkBlob,
        bytes32 pkBlobCodehash,
        bytes32 userSalt
    ) public view returns (address predicted, bytes32 trDigest) {
        trDigest = VERIFIER_ADAPTER.validatePkBlobForRegistration(pkBlob, pkBlobCodehash);
        bytes32 fullSalt = _deriveCreate2Salt(owner, pkBlob, pkBlobCodehash, userSalt);
        bytes memory creationCode = abi.encodePacked(
            type(QapitumVault).creationCode,
            abi.encode(
                owner,
                address(VERIFIER_ADAPTER),
                address(MORPHO_ADAPTER),
                pkBlob,
                pkBlobCodehash,
                trDigest,
                DEFAULT_FEE_RECIPIENT,
                DEFAULT_FEE_BPS
            )
        );
        bytes32 hash = keccak256(
            abi.encodePacked(bytes1(0xff), address(this), fullSalt, keccak256(creationCode))
        );
        predicted = address(uint160(uint256(hash)));
    }

    /// @notice Deploys a personal QapitumVault after verifying the pkBlob registration rules
    ///         and the owner's ML-DSA-44 enrollment signature (`nonce = 0`).
    function createVault(
        address owner,
        address pkBlob,
        bytes32 pkBlobCodehash,
        bytes32 userSalt,
        uint64 deadline,
        bytes calldata enrollmentPqSignature
    ) external returns (address vaultAddress) {
        if (block.timestamp > deadline) {
            revert EnrollmentExpired(deadline, block.timestamp);
        }

        (address predicted, bytes32 trDigest) =
            predictVaultAddress(owner, pkBlob, pkBlobCodehash, userSalt);

        bytes memory enrollmentMessage = QapitumAuthEncoding.encode(
            QapitumAuthEncoding.AuthPayload({
                chainId: block.chainid,
                vault: predicted,
                action: QapitumAuthEncoding.ACTION_ENROLL_VAULT,
                strategyAddress: MORPHO_ADAPTER.MORPHO_VAULT(),
                protocolFeeBps: DEFAULT_FEE_BPS,
                targetAddress: address(this),
                primaryAmount: uint256(pkBlobCodehash),
                recipient: owner,
                minOutput: 0,
                nonce: 0,
                deadline: deadline,
                relayerFeeCap: 0,
                designatedRelayer: address(0)
            })
        );

        bool accepted = VERIFIER_ADAPTER.verifyAuthorization(
            pkBlob,
            pkBlobCodehash,
            enrollmentMessage,
            enrollmentPqSignature
        );
        if (!accepted) revert InvalidEnrollmentSignature();

        bytes32 fullSalt = _deriveCreate2Salt(owner, pkBlob, pkBlobCodehash, userSalt);
        QapitumVault deployed = new QapitumVault{salt: fullSalt}(
            owner,
            address(VERIFIER_ADAPTER),
            address(MORPHO_ADAPTER),
            pkBlob,
            pkBlobCodehash,
            trDigest,
            DEFAULT_FEE_RECIPIENT,
            DEFAULT_FEE_BPS
        );
        vaultAddress = address(deployed);

        isQapitumVault[vaultAddress] = true;
        _vaultsByOwner[owner].push(vaultAddress);
        _allVaults.push(vaultAddress);

        emit VaultCreated(
            owner,
            vaultAddress,
            pkBlob,
            pkBlobCodehash,
            trDigest,
            DEFAULT_FEE_RECIPIENT,
            DEFAULT_FEE_BPS
        );
    }

    function getVaultsByOwner(address owner) external view returns (address[] memory) {
        return _vaultsByOwner[owner];
    }

    function totalVaults() external view returns (uint256) {
        return _allVaults.length;
    }

    function vaultAt(uint256 index) external view returns (address) {
        return _allVaults[index];
    }

    function _deriveCreate2Salt(
        address owner,
        address pkBlob,
        bytes32 pkBlobCodehash,
        bytes32 userSalt
    ) internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                owner,
                pkBlob,
                pkBlobCodehash,
                DEFAULT_FEE_RECIPIENT,
                DEFAULT_FEE_BPS,
                userSalt
            )
        );
    }
}
