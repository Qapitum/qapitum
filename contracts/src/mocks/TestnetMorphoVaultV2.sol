// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title TestnetMorphoVaultV2
/// @notice Explicitly labeled local/testnet ERC-4626 vault modeling Morpho VaultV2 behavior:
///           - 6-decimal USDG underlying + 12-decimal virtual offset = 18-decimal shares (like steakUSDG)
///           - `maxDeposit`, `maxMint`, `maxWithdraw`, and `maxRedeem` return 0 when `emulateMorphoV2MaxZero` is true
///             while overriding `deposit`/`redeem`/`withdraw` to check real liquidity instead of `maxDeposit`.
contract TestnetMorphoVaultV2 is ERC4626 {
    using SafeERC20 for IERC20;

    bool public emulateMorphoV2MaxZero;
    uint256 public liquidityLockBps; // Simulates temporary borrower utilization / illiquidity

    error InsufficientAvailableLiquidity(uint256 requested, uint256 available);

    constructor(IERC20 underlyingAsset, bool emulateV2MaxZero)
        ERC20("Testnet Morpho USDG VaultV2 (Simulation)", "tSteakUSDG")
        ERC4626(underlyingAsset)
    {
        emulateMorphoV2MaxZero = emulateV2MaxZero;
    }

    function _decimalsOffset() internal pure override returns (uint8) {
        return 12; // 6 + 12 = 18 share decimals, matching Steakhouse USDG on Robinhood Chain
    }

    function setLiquidityLockBps(uint256 lockBps) external {
        require(lockBps <= 10_000, "BPS");
        liquidityLockBps = lockBps;
    }

    function availableLiquidity() public view returns (uint256) {
        uint256 total = totalAssets();
        uint256 locked = (total * liquidityLockBps) / 10_000;
        return total - locked;
    }

    function maxDeposit(address receiver) public view override returns (uint256) {
        if (emulateMorphoV2MaxZero) return 0;
        return super.maxDeposit(receiver);
    }

    function maxMint(address receiver) public view override returns (uint256) {
        if (emulateMorphoV2MaxZero) return 0;
        return super.maxMint(receiver);
    }

    function maxWithdraw(address owner) public view override returns (uint256) {
        if (emulateMorphoV2MaxZero) return 0;
        return super.maxWithdraw(owner);
    }

    function maxRedeem(address owner) public view override returns (uint256) {
        if (emulateMorphoV2MaxZero) return 0;
        return super.maxRedeem(owner);
    }

    function deposit(uint256 assets, address receiver) public override returns (uint256) {
        uint256 shares = previewDeposit(assets);
        _deposit(_msgSender(), receiver, assets, shares);
        return shares;
    }

    function redeem(uint256 shares, address receiver, address owner)
        public
        override
        returns (uint256)
    {
        uint256 assets = previewRedeem(shares);
        uint256 avail = availableLiquidity();
        if (assets > avail) revert InsufficientAvailableLiquidity(assets, avail);
        _withdraw(_msgSender(), receiver, owner, assets, shares);
        return assets;
    }

    function withdraw(uint256 assets, address receiver, address owner)
        public
        override
        returns (uint256)
    {
        uint256 avail = availableLiquidity();
        if (assets > avail) revert InsufficientAvailableLiquidity(assets, avail);
        uint256 shares = previewWithdraw(assets);
        _withdraw(_msgSender(), receiver, owner, assets, shares);
        return shares;
    }
}
