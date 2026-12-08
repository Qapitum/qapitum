// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IMorphoAdapter} from "./interfaces/IMorphoAdapter.sol";

/// @title MorphoAdapter
/// @notice Stateless, non-custodial ERC-4626 adapter tailored for verified Morpho USDG vaults
///         (including Morpho VaultV2 where `maxDeposit` and `maxRedeem` return 0 by specification).
/// @dev Holds zero resting assets or shares between calls; shares are minted directly to the calling
///      `QapitumVault` and redeemed assets return directly to the calling `QapitumVault`.
contract MorphoAdapter is IMorphoAdapter, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public immutable override ASSET;
    address public immutable override MORPHO_VAULT;

    error InvalidAdapterTarget();
    error AssetMismatch(address vaultAsset, address expectedAsset);
    error ZeroAmount();
    error InsufficientSharesReceived(uint256 received, uint256 minimumRequired);
    error InsufficientAssetsReceived(uint256 received, uint256 minimumRequired);

    constructor(address assetAddress, address morphoVaultAddress) {
        if (
            assetAddress == address(0) ||
            morphoVaultAddress == address(0) ||
            assetAddress.code.length == 0 ||
            morphoVaultAddress.code.length == 0
        ) {
            revert InvalidAdapterTarget();
        }
        address vaultAsset = IERC4626(morphoVaultAddress).asset();
        if (vaultAsset != assetAddress) {
            revert AssetMismatch(vaultAsset, assetAddress);
        }
        ASSET = assetAddress;
        MORPHO_VAULT = morphoVaultAddress;
    }

    /// @inheritdoc IMorphoAdapter
    function supplyAssets(uint256 assets, uint256 minSharesOut)
        external
        override
        nonReentrant
        returns (uint256 sharesReceived)
    {
        if (assets == 0) revert ZeroAmount();

        IERC20 assetToken = IERC20(ASSET);
        IERC4626 vault = IERC4626(MORPHO_VAULT);

        uint256 balBefore = assetToken.balanceOf(address(this));
        assetToken.safeTransferFrom(msg.sender, address(this), assets);
        uint256 actualIn = assetToken.balanceOf(address(this)) - balBefore;
        if (actualIn == 0) revert ZeroAmount();

        uint256 callerSharesBefore = vault.balanceOf(msg.sender);
        assetToken.forceApprove(MORPHO_VAULT, actualIn);
        vault.deposit(actualIn, msg.sender);
        assetToken.forceApprove(MORPHO_VAULT, 0);

        sharesReceived = vault.balanceOf(msg.sender) - callerSharesBefore;
        if (sharesReceived == 0 || sharesReceived < minSharesOut) {
            revert InsufficientSharesReceived(sharesReceived, minSharesOut);
        }
    }

    /// @inheritdoc IMorphoAdapter
    function redeemShares(uint256 shares, uint256 minAssetsOut)
        external
        override
        nonReentrant
        returns (uint256 assetsReceived)
    {
        if (shares == 0) revert ZeroAmount();

        IERC20 assetToken = IERC20(ASSET);
        IERC4626 vault = IERC4626(MORPHO_VAULT);

        IERC20(MORPHO_VAULT).safeTransferFrom(msg.sender, address(this), shares);

        uint256 callerAssetsBefore = assetToken.balanceOf(msg.sender);
        vault.redeem(shares, msg.sender, address(this));
        assetsReceived = assetToken.balanceOf(msg.sender) - callerAssetsBefore;

        if (assetsReceived == 0 || assetsReceived < minAssetsOut) {
            revert InsufficientAssetsReceived(assetsReceived, minAssetsOut);
        }
    }

    function previewSupply(uint256 assets) external view override returns (uint256) {
        return IERC4626(MORPHO_VAULT).previewDeposit(assets);
    }

    function previewRedeemShares(uint256 shares) external view override returns (uint256) {
        return IERC4626(MORPHO_VAULT).previewRedeem(shares);
    }

    function convertToAssets(uint256 shares) external view override returns (uint256) {
        return IERC4626(MORPHO_VAULT).convertToAssets(shares);
    }

    function convertToShares(uint256 assets) external view override returns (uint256) {
        return IERC4626(MORPHO_VAULT).convertToShares(assets);
    }
}
