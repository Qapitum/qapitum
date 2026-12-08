// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, console2} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {MorphoAdapter} from "../src/MorphoAdapter.sol";

/// @notice Live Robinhood Chain Mainnet (4663) fork integration test verifying Qapitum's MorphoAdapter
///         directly against the verified USDG ERC-20 and Steakhouse USDG Morpho VaultV2 contracts.
///         Gated behind `RUN_ROBINHOOD_FORK_TEST=true` so standard offline CI remains deterministic.
contract RobinhoodMainnetForkTest is Test {
    address internal constant ROBINHOOD_USDG = 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168;
    address internal constant STEAKHOUSE_USDG_VAULT_V2 = 0xBeEff033F34C046626B8D0A041844C5d1A5409dd;

    function test_ForkRobinhoodChainLiveUsdgAndSteakhouseMorphoVaultV2() public {
        if (!vm.envOr("RUN_ROBINHOOD_FORK_TEST", false)) {
            return;
        }

        string memory rpcUrl = vm.envOr(
            "ROBINHOOD_MAINNET_RPC_URL",
            string("https://rpc.mainnet.chain.robinhood.com")
        );
        vm.createSelectFork(rpcUrl);
        assertEq(block.chainid, 4663);

        MorphoAdapter adapter = new MorphoAdapter(ROBINHOOD_USDG, STEAKHOUSE_USDG_VAULT_V2);
        IERC20 usdg = IERC20(ROBINHOOD_USDG);
        IERC4626 vaultV2 = IERC4626(STEAKHOUSE_USDG_VAULT_V2);

        // Confirm live Morpho VaultV2 returns 0 for maxDeposit by specification while totalAssets > 0
        assertEq(vaultV2.maxDeposit(address(this)), 0);
        uint256 liveTotalAssets = vaultV2.totalAssets();
        assertGt(liveTotalAssets, 1_000_000_000);
        console2.log("Live Robinhood Chain Steakhouse USDG totalAssets (6 dec):", liveTotalAssets);

        // Source 10,000 USDG on the fork from Morpho Core (avoids slow remote RPC storage-slot brute-forcing)
        address morphoCore = 0x9D53d5E3bd5E8d4Cbfa6DB1ca238AEA02E651010;
        address testVaultCaller = address(0xCAFEBEEF);
        vm.prank(morphoCore);
        usdg.transfer(testVaultCaller, 10_000_000_000);

        vm.startPrank(testVaultCaller);
        usdg.approve(address(adapter), 10_000_000_000);
        uint256 sharesMinted = adapter.supplyAssets(10_000_000_000, 1);
        assertGt(sharesMinted, 0);
        assertEq(vaultV2.balanceOf(testVaultCaller), sharesMinted);

        // Redeem shares back to USDG through MorphoAdapter
        IERC20(STEAKHOUSE_USDG_VAULT_V2).approve(address(adapter), sharesMinted);
        uint256 assetsReturned = adapter.redeemShares(sharesMinted, 9_999_990_000);
        vm.stopPrank();

        assertApproxEqAbs(assetsReturned, 10_000_000_000, 5);
        console2.log("Fork roundtrip 10,000 USDG -> steakUSDG -> USDG returned:", assetsReturned);
    }
}
