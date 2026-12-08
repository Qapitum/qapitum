// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IPQVerifierAdapter} from "./interfaces/IPQVerifierAdapter.sol";
import {IMorphoAdapter} from "./interfaces/IMorphoAdapter.sol";
import {QapitumAuthEncoding} from "./libraries/QapitumAuthEncoding.sol";

/// @title QapitumVault
/// @notice Non-custodial, non-upgradeable personal yield vault enforcing mandatory onchain
///         NIST FIPS 204 ML-DSA-44 signatures for every withdrawal and key rotation.
/// @dev    Accounting invariants:
///           1. 0% fee on deposited principal; at most `FEE_BPS` (<= 1000 bps = 10%) on positive
///              realized yield above proportional cost basis and any prior unrecovered realized loss.
///           2. Ordinary ECDSA `OWNER` address has zero withdrawal or key-override authority.
///           3. No arbitrary external calls, no share transfers, no admin seizure, no upgrade hooks.
contract QapitumVault is ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint16 public constant MAX_FEE_BPS = 1_000; // 10.00% hard ceiling on realized positive yield
    uint256 public constant BPS_DENOMINATOR = 10_000;

    address public immutable OWNER;
    address public immutable FACTORY;
    IPQVerifierAdapter public immutable VERIFIER_ADAPTER;
    IMorphoAdapter public immutable MORPHO_ADAPTER;
    IERC20 public immutable ASSET;
    IERC4626 public immutable MORPHO_VAULT;
    address public immutable FEE_RECIPIENT;
    uint16 public immutable FEE_BPS;

    address public pkBlob;
    bytes32 public pkBlobCodehash;
    bytes32 public trDigest;

    uint64 public nonce;

    uint256 public trackedShares;
    uint256 public costBasisAssets;
    uint256 public lossCarryforwardAssets;
    uint256 public cumulativeDepositedAssets;
    uint256 public cumulativeWithdrawnNetAssets;
    uint256 public cumulativeRealizedGainAssets;
    uint256 public cumulativeRealizedLossAssets;
    uint256 public cumulativeFeesPaidAssets;

    struct WithdrawalAuth {
        uint256 amountOrShares;
        address recipient;
        uint256 minNetAssetsOut;
        uint64 deadline;
        uint128 relayerFeeCap;
        uint128 relayerFee;
        address designatedRelayer;
    }

    event Deposited(
        address indexed caller,
        uint256 assetsSupplied,
        uint256 sharesMinted,
        uint256 newCostBasisAssets,
        uint256 newTrackedShares
    );

    event Withdrawn(
        uint64 indexed usedNonce,
        address indexed recipient,
        address indexed submitter,
        uint256 sharesBurned,
        uint256 grossAssetsOut,
        uint256 principalPortion,
        uint256 realizedGain,
        uint256 realizedLoss,
        uint256 protocolFee,
        uint256 relayerFee,
        uint256 netAssetsToRecipient
    );

    event PqKeyRotated(
        uint64 indexed usedNonce,
        address indexed oldPkBlob,
        address indexed newPkBlob,
        bytes32 newPkBlobCodehash,
        bytes32 newTrDigest
    );

    error InvalidConfiguration();
    error FeeExceedsCeiling(uint16 feeBps);
    error ZeroAmount();
    error InvalidRecipient();
    error AuthorizationExpired(uint64 deadline, uint256 currentTimestamp);
    error UnauthorizedRelayer(address caller, address designatedRelayer);
    error RelayerFeeExceedsCap(uint128 requestedFee, uint128 signedCap);
    error InvalidPostQuantumSignature();
    error InsufficientVaultShares(uint256 requested, uint256 available);
    error SlippageExceeded(uint256 netReceived, uint256 minimumRequired);

    constructor(
        address ownerAddress,
        address verifierAdapterAddress,
        address morphoAdapterAddress,
        address initialPkBlob,
        bytes32 initialPkBlobCodehash,
        bytes32 initialTrDigest,
        address feeRecipientAddress,
        uint16 feeBpsValue
    ) {
        if (
            ownerAddress == address(0) ||
            verifierAdapterAddress == address(0) ||
            morphoAdapterAddress == address(0) ||
            initialPkBlob == address(0) ||
            initialPkBlobCodehash == bytes32(0)
        ) {
            revert InvalidConfiguration();
        }
        if (feeBpsValue > MAX_FEE_BPS) {
            revert FeeExceedsCeiling(feeBpsValue);
        }
        if (feeBpsValue > 0 && feeRecipientAddress == address(0)) {
            revert InvalidConfiguration();
        }

        OWNER = ownerAddress;
        FACTORY = msg.sender;
        VERIFIER_ADAPTER = IPQVerifierAdapter(verifierAdapterAddress);
        MORPHO_ADAPTER = IMorphoAdapter(morphoAdapterAddress);
        ASSET = IERC20(IMorphoAdapter(morphoAdapterAddress).ASSET());
        MORPHO_VAULT = IERC4626(IMorphoAdapter(morphoAdapterAddress).MORPHO_VAULT());
        FEE_RECIPIENT = feeRecipientAddress;
        FEE_BPS = feeBpsValue;

        pkBlob = initialPkBlob;
        pkBlobCodehash = initialPkBlobCodehash;
        trDigest = initialTrDigest;
        // Nonce 0 is consumed during factory enrollment PoP verification; vault starts at nonce 1.
        nonce = 1;
    }

    /// @notice Supplies USDG into the configured Morpho lending vault on behalf of this vault.
    function deposit(uint256 assets, uint256 minSharesOut)
        external
        nonReentrant
        returns (uint256 sharesMinted)
    {
        if (assets == 0) revert ZeroAmount();

        uint256 balBefore = ASSET.balanceOf(address(this));
        ASSET.safeTransferFrom(msg.sender, address(this), assets);
        uint256 actualIn = ASSET.balanceOf(address(this)) - balBefore;
        if (actualIn == 0) revert ZeroAmount();

        ASSET.forceApprove(address(MORPHO_ADAPTER), actualIn);
        sharesMinted = MORPHO_ADAPTER.supplyAssets(actualIn, minSharesOut);
        ASSET.forceApprove(address(MORPHO_ADAPTER), 0);

        trackedShares += sharesMinted;
        costBasisAssets += actualIn;
        cumulativeDepositedAssets += actualIn;

        emit Deposited(msg.sender, actualIn, sharesMinted, costBasisAssets, trackedShares);
    }

    /// @notice Withdraws by specifying a target gross USDG asset amount (`ACTION_WITHDRAW_ASSETS`),
    ///         converting to exact shares via `MORPHO_VAULT.previewWithdraw` while requiring
    ///         a valid ML-DSA-44 signature over the exact operation parameters.
    function withdrawAssets(WithdrawalAuth calldata auth, bytes calldata pqSignature)
        external
        nonReentrant
        returns (uint256 netAssetsOut, uint256 sharesBurned)
    {
        if (auth.amountOrShares == 0) revert ZeroAmount();

        uint64 usedNonce = _validateAndConsumeAuth(
            QapitumAuthEncoding.ACTION_WITHDRAW_ASSETS,
            address(ASSET),
            auth.amountOrShares,
            auth.recipient,
            auth.minNetAssetsOut,
            auth.deadline,
            auth.relayerFeeCap,
            auth.relayerFee,
            auth.designatedRelayer,
            pqSignature
        );

        sharesBurned = MORPHO_VAULT.previewWithdraw(auth.amountOrShares);
        uint256 totalSharesAvailable = MORPHO_VAULT.balanceOf(address(this));
        if (sharesBurned > totalSharesAvailable) {
            // Cap to full share balance if rounding added 1 wei on full exit, subject to minNetAssetsOut
            if (sharesBurned <= totalSharesAvailable + 2 && totalSharesAvailable > 0) {
                sharesBurned = totalSharesAvailable;
            } else {
                revert InsufficientVaultShares(sharesBurned, totalSharesAvailable);
            }
        }

        netAssetsOut = _executeRedemptionAndAccounting(usedNonce, sharesBurned, auth);
    }

    /// @notice Redeems an exact quantity of Morpho vault shares (`ACTION_REDEEM_SHARES`),
    ///         requiring a valid ML-DSA-44 signature over the exact operation parameters.
    function redeemShares(WithdrawalAuth calldata auth, bytes calldata pqSignature)
        external
        nonReentrant
        returns (uint256 netAssetsOut)
    {
        if (auth.amountOrShares == 0) revert ZeroAmount();

        uint64 usedNonce = _validateAndConsumeAuth(
            QapitumAuthEncoding.ACTION_REDEEM_SHARES,
            address(ASSET),
            auth.amountOrShares,
            auth.recipient,
            auth.minNetAssetsOut,
            auth.deadline,
            auth.relayerFeeCap,
            auth.relayerFee,
            auth.designatedRelayer,
            pqSignature
        );

        netAssetsOut = _executeRedemptionAndAccounting(usedNonce, auth.amountOrShares, auth);
    }

    /// @notice Rotates the bound ML-DSA-44 public key blob (`ACTION_ROTATE_PQ_KEY`),
    ///         requiring a valid ML-DSA-44 signature from the CURRENT bound key AND full
    ///         registration validation of the new key blob.
    function rotatePqKey(
        address newPkBlob,
        bytes32 newPkBlobCodehash,
        uint64 deadline,
        uint128 relayerFeeCap,
        address designatedRelayer,
        bytes calldata currentKeyPqSignature
    ) external nonReentrant {
        bytes32 newTrDigest =
            VERIFIER_ADAPTER.validatePkBlobForRegistration(newPkBlob, newPkBlobCodehash);

        uint64 usedNonce = _validateAndConsumeAuth(
            QapitumAuthEncoding.ACTION_ROTATE_PQ_KEY,
            newPkBlob,
            uint256(newPkBlobCodehash),
            OWNER,
            0,
            deadline,
            relayerFeeCap,
            0,
            designatedRelayer,
            currentKeyPqSignature
        );

        address previousBlob = pkBlob;
        pkBlob = newPkBlob;
        pkBlobCodehash = newPkBlobCodehash;
        trDigest = newTrDigest;

        emit PqKeyRotated(usedNonce, previousBlob, newPkBlob, newPkBlobCodehash, newTrDigest);
    }

    /// @notice Read-only summary of current vault position, accrued unrealized yield, and estimated fees.
    function positionSummary()
        external
        view
        returns (
            uint256 currentShares,
            uint256 grossPositionAssets,
            uint256 remainingCostBasisAssets,
            uint256 unrealizedGainAssets,
            uint256 estimatedFeeOnFullExit,
            uint256 estimatedNetPositionAssets
        )
    {
        currentShares = MORPHO_VAULT.balanceOf(address(this));
        grossPositionAssets = currentShares == 0 ? 0 : MORPHO_VAULT.convertToAssets(currentShares);
        remainingCostBasisAssets = costBasisAssets;

        if (grossPositionAssets > remainingCostBasisAssets) {
            unrealizedGainAssets = grossPositionAssets - remainingCostBasisAssets;
            uint256 lossOffset = Math.min(unrealizedGainAssets, lossCarryforwardAssets);
            uint256 chargeable = unrealizedGainAssets - lossOffset;
            if (FEE_BPS > 0 && FEE_RECIPIENT != address(0) && chargeable > 0) {
                estimatedFeeOnFullExit = Math.mulDiv(
                    chargeable,
                    FEE_BPS,
                    BPS_DENOMINATOR,
                    Math.Rounding.Floor
                );
            }
        }
        estimatedNetPositionAssets = grossPositionAssets - estimatedFeeOnFullExit;
    }

    // --------------------------------------------------------- internal helpers

    function _validateAndConsumeAuth(
        uint8 action,
        address targetAddress,
        uint256 primaryAmount,
        address recipient,
        uint256 minOutput,
        uint64 deadline,
        uint128 relayerFeeCap,
        uint128 relayerFee,
        address designatedRelayer,
        bytes calldata pqSignature
    ) internal returns (uint64 consumedNonce) {
        if (recipient == address(0)) revert InvalidRecipient();
        if (block.timestamp > deadline) {
            revert AuthorizationExpired(deadline, block.timestamp);
        }
        if (designatedRelayer != address(0) && msg.sender != designatedRelayer) {
            revert UnauthorizedRelayer(msg.sender, designatedRelayer);
        }
        if (relayerFee > relayerFeeCap) {
            revert RelayerFeeExceedsCap(relayerFee, relayerFeeCap);
        }

        consumedNonce = nonce;
        nonce = consumedNonce + 1;

        bytes memory canonicalMessage = QapitumAuthEncoding.encode(
            QapitumAuthEncoding.AuthPayload({
                chainId: block.chainid,
                vault: address(this),
                action: action,
                strategyAddress: address(MORPHO_VAULT),
                protocolFeeBps: FEE_BPS,
                targetAddress: targetAddress,
                primaryAmount: primaryAmount,
                recipient: recipient,
                minOutput: minOutput,
                nonce: consumedNonce,
                deadline: deadline,
                relayerFeeCap: relayerFeeCap,
                designatedRelayer: designatedRelayer
            })
        );

        bool valid = VERIFIER_ADAPTER.verifyAuthorization(
            pkBlob,
            pkBlobCodehash,
            canonicalMessage,
            pqSignature
        );
        if (!valid) revert InvalidPostQuantumSignature();
    }

    function _executeRedemptionAndAccounting(
        uint64 usedNonce,
        uint256 sharesToBurn,
        WithdrawalAuth calldata auth
    ) internal returns (uint256 netAssetsToRecipient) {
        uint256 totalSharesBefore = MORPHO_VAULT.balanceOf(address(this));
        if (sharesToBurn == 0 || sharesToBurn > totalSharesBefore) {
            revert InsufficientVaultShares(sharesToBurn, totalSharesBefore);
        }

        // Share-based proportional cost-basis allocation BEFORE external Morpho redeem call (CEI)
        uint256 principalPortion;
        if (sharesToBurn == totalSharesBefore) {
            principalPortion = costBasisAssets;
        } else {
            principalPortion = Math.min(
                costBasisAssets,
                Math.mulDiv(costBasisAssets, sharesToBurn, totalSharesBefore, Math.Rounding.Ceil)
            );
        }
        costBasisAssets -= principalPortion;

        if (sharesToBurn >= trackedShares) {
            trackedShares = 0;
        } else {
            trackedShares -= sharesToBurn;
        }

        // Redeem shares via MorphoAdapter and measure exact USDG received by this vault
        IERC20(address(MORPHO_VAULT)).forceApprove(address(MORPHO_ADAPTER), sharesToBurn);
        uint256 grossAssetsOut = MORPHO_ADAPTER.redeemShares(sharesToBurn, 1);
        IERC20(address(MORPHO_VAULT)).forceApprove(address(MORPHO_ADAPTER), 0);

        uint256 realizedGain = 0;
        uint256 realizedLoss = 0;
        uint256 protocolFee = 0;

        if (grossAssetsOut > principalPortion) {
            realizedGain = grossAssetsOut - principalPortion;
            cumulativeRealizedGainAssets += realizedGain;

            // High-water loss recovery: offset prior realized principal losses before charging yield fee
            uint256 lossOffset = Math.min(realizedGain, lossCarryforwardAssets);
            lossCarryforwardAssets -= lossOffset;
            uint256 chargeableGain = realizedGain - lossOffset;

            if (FEE_BPS > 0 && FEE_RECIPIENT != address(0) && chargeableGain > 0) {
                protocolFee = Math.mulDiv(
                    chargeableGain,
                    FEE_BPS,
                    BPS_DENOMINATOR,
                    Math.Rounding.Floor
                );
            }
        } else if (principalPortion > grossAssetsOut) {
            realizedLoss = principalPortion - grossAssetsOut;
            lossCarryforwardAssets += realizedLoss;
            cumulativeRealizedLossAssets += realizedLoss;
        }

        uint256 totalDeductions = protocolFee + uint256(auth.relayerFee);
        if (grossAssetsOut < totalDeductions) {
            revert SlippageExceeded(0, auth.minNetAssetsOut);
        }

        netAssetsToRecipient = grossAssetsOut - totalDeductions;
        if (netAssetsToRecipient < auth.minNetAssetsOut) {
            revert SlippageExceeded(netAssetsToRecipient, auth.minNetAssetsOut);
        }

        // Update all remaining state accumulators BEFORE outgoing ERC-20 transfers (CEI)
        if (protocolFee > 0) {
            cumulativeFeesPaidAssets += protocolFee;
        }
        cumulativeWithdrawnNetAssets += netAssetsToRecipient;

        if (protocolFee > 0) {
            ASSET.safeTransfer(FEE_RECIPIENT, protocolFee);
        }
        if (auth.relayerFee > 0) {
            ASSET.safeTransfer(msg.sender, uint256(auth.relayerFee));
        }
        ASSET.safeTransfer(auth.recipient, netAssetsToRecipient);

        emit Withdrawn(
            usedNonce,
            auth.recipient,
            msg.sender,
            sharesToBurn,
            grossAssetsOut,
            principalPortion,
            realizedGain,
            realizedLoss,
            protocolFee,
            auth.relayerFee,
            netAssetsToRecipient
        );
    }
}
