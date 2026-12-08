// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @title TestnetUSDG
/// @notice Explicitly labeled local/testnet simulation ERC-20 token (6 decimals).
///         Never used in mainnet configuration.
contract TestnetUSDG is ERC20 {
    constructor() ERC20("Testnet Global Dollar (Simulation)", "tUSDG") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function burnFromVaultForLossSimulation(address vault, uint256 amount) external {
        _burn(vault, amount);
    }
}
