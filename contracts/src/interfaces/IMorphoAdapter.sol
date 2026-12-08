// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

interface IMorphoAdapter {
    function ASSET() external view returns (address);
    function MORPHO_VAULT() external view returns (address);

    function supplyAssets(uint256 assets, uint256 minSharesOut)
        external
        returns (uint256 sharesReceived);

    function redeemShares(uint256 shares, uint256 minAssetsOut)
        external
        returns (uint256 assetsReceived);

    function previewSupply(uint256 assets) external view returns (uint256);
    function previewRedeemShares(uint256 shares) external view returns (uint256);
    function convertToAssets(uint256 shares) external view returns (uint256);
    function convertToShares(uint256 assets) external view returns (uint256);
}
