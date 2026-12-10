// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {MLDSA44Verifier} from "../src/vendor/mldsa/MLDSA44Verifier.sol";
import {PQVerifierAdapter} from "../src/PQVerifierAdapter.sol";
import {MorphoAdapter} from "../src/MorphoAdapter.sol";
import {QapitumVaultFactory} from "../src/QapitumVaultFactory.sol";
import {TestnetUSDG} from "../src/mocks/TestnetUSDG.sol";
import {TestnetMorphoVaultV2} from "../src/mocks/TestnetMorphoVaultV2.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract DeployQapitum is Script {
    bytes32 internal constant F1600_CODEHASH =
        0x4afb4435879cdf8e50474c7aab2bc3a679caed432550ad6dba64f509309a817b;
    uint256 internal constant F1600_RUNTIME_SIZE = 21_622;

    error MainnetDeploymentGateLocked();

    struct DeploymentOutput {
        address f1600Helper;
        address mldsa44Verifier;
        address verifierAdapter;
        address asset;
        address morphoVault;
        address morphoAdapter;
        address vaultFactory;
    }

    function run() external returns (DeploymentOutput memory out) {
        string memory helperHexRaw = vm.readFile("helpers/f1600_170.hex");
        bytes memory helperRuntime = vm.parseBytes(string.concat("0x", _stripWhitespace(helperHexRaw)));
        require(helperRuntime.length == F1600_RUNTIME_SIZE, "f1600 size mismatch");
        require(keccak256(helperRuntime) == F1600_CODEHASH, "f1600 hash mismatch");

        address defaultAsset = block.chainid == 4663
            ? 0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168
            : address(0);
        address defaultMorphoVault = block.chainid == 4663
            ? 0xBeEff033F34C046626B8D0A041844C5d1A5409dd
            : address(0);
        address defaultFeeRecipient = block.chainid == 4663
            ? 0x000000000000000000000000000000000000dEaD
            : address(0);
        uint256 defaultFeeBps = block.chainid == 4663 ? uint256(300) : uint256(0);

        address configuredAsset = vm.envOr("QAPITUM_ASSET_ADDRESS", defaultAsset);
        address configuredMorphoVault = vm.envOr("QAPITUM_MORPHO_VAULT_ADDRESS", defaultMorphoVault);
        address feeRecipient = vm.envOr("QAPITUM_FEE_RECIPIENT", defaultFeeRecipient);
        uint16 feeBps = uint16(vm.envOr("QAPITUM_INITIAL_FEE_BPS", defaultFeeBps));

        vm.startBroadcast();

        // 1. Deploy Keccak-f[1600] helper runtime
        bytes memory helperInit = abi.encodePacked(
            hex"61",
            uint16(helperRuntime.length),
            hex"8061000b5f395ff3",
            helperRuntime
        );
        address helperAddr;
        assembly ("memory-safe") {
            helperAddr := create(0, add(helperInit, 32), mload(helperInit))
        }
        require(helperAddr != address(0) && helperAddr.codehash == F1600_CODEHASH, "helper deploy failed");
        out.f1600Helper = helperAddr;

        // 2. Deploy MLDSA44Verifier + PQVerifierAdapter
        MLDSA44Verifier verifier = new MLDSA44Verifier(out.f1600Helper);
        out.mldsa44Verifier = address(verifier);

        PQVerifierAdapter vAdapter = new PQVerifierAdapter(out.mldsa44Verifier, out.f1600Helper);
        out.verifierAdapter = address(vAdapter);

        // 3. Resolve or deploy local/testnet simulation USDG + Morpho VaultV2
        if (configuredAsset == address(0) || configuredMorphoVault == address(0)) {
            require(block.chainid != 4663, "Mainnet requires verified external addresses");
            TestnetUSDG tUsdg = new TestnetUSDG();
            TestnetMorphoVaultV2 tVault = new TestnetMorphoVaultV2(IERC20(address(tUsdg)), true);
            out.asset = address(tUsdg);
            out.morphoVault = address(tVault);
        } else {
            out.asset = configuredAsset;
            out.morphoVault = configuredMorphoVault;
        }

        // 4. Deploy MorphoAdapter + QapitumVaultFactory
        MorphoAdapter mAdapter = new MorphoAdapter(out.asset, out.morphoVault);
        out.morphoAdapter = address(mAdapter);

        QapitumVaultFactory factory = new QapitumVaultFactory(
            out.verifierAdapter,
            out.morphoAdapter,
            feeRecipient,
            feeBps
        );
        out.vaultFactory = address(factory);

        vm.stopBroadcast();

        console2.log("f1600Helper     :", out.f1600Helper);
        console2.log("mldsa44Verifier :", out.mldsa44Verifier);
        console2.log("verifierAdapter :", out.verifierAdapter);
        console2.log("asset           :", out.asset);
        console2.log("morphoVault     :", out.morphoVault);
        console2.log("morphoAdapter   :", out.morphoAdapter);
        console2.log("vaultFactory    :", out.vaultFactory);
    }

    function _stripWhitespace(string memory s) internal pure returns (string memory) {
        bytes memory b = bytes(s);
        bytes memory res = new bytes(b.length);
        uint256 k = 0;
        for (uint256 i = 0; i < b.length; ++i) {
            uint8 c = uint8(b[i]);
            if (c == 0x20 || c == 0x09 || c == 0x0a || c == 0x0d) continue;
            res[k++] = b[i];
        }
        assembly ("memory-safe") {
            mstore(res, k)
        }
        return string(res);
    }
}
