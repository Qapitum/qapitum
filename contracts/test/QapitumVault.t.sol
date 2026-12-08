// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test, stdJson, console2} from "forge-std/Test.sol";
import {MLDSA44Verifier} from "../src/vendor/mldsa/MLDSA44Verifier.sol";
import {PQVerifierAdapter} from "../src/PQVerifierAdapter.sol";
import {MorphoAdapter} from "../src/MorphoAdapter.sol";
import {QapitumVault} from "../src/QapitumVault.sol";
import {QapitumVaultFactory} from "../src/QapitumVaultFactory.sol";
import {TestnetUSDG} from "../src/mocks/TestnetUSDG.sol";
import {TestnetMorphoVaultV2} from "../src/mocks/TestnetMorphoVaultV2.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract QapitumVaultTest is Test {
    using stdJson for string;

    string internal fixtureJson;

    address internal deployer;
    address internal owner1;
    address internal recipient1;
    address internal relayer1;
    address internal feeRecipient;

    address internal f1600Helper;
    MLDSA44Verifier internal verifier;
    PQVerifierAdapter internal verifierAdapter;
    TestnetUSDG internal usdg;
    TestnetMorphoVaultV2 internal morphoVault;
    MorphoAdapter internal morphoAdapter;
    QapitumVaultFactory internal factory;
    QapitumVaultFactory internal zeroFeeFactory;

    address internal pkBlob1Addr;
    address internal pkBlob2Addr;
    bytes32 internal pkBlob1Codehash;
    bytes32 internal pkBlob2Codehash;
    bytes internal pkBlob1Bytes;
    bytes internal pkBlob2Bytes;

    bytes32 internal userSalt1;
    bytes32 internal userSaltZeroFee;
    uint64 internal deadline;

    address internal expectedVault1;
    address internal expectedVaultZeroFee;

    function setUp() public {
        vm.chainId(31337);
        vm.warp(1_770_000_000);

        fixtureJson = vm.readFile("test/fixtures/mldsa44-vectors.json");

        deployer = fixtureJson.readAddress(".addresses.deployer");
        owner1 = fixtureJson.readAddress(".addresses.owner1");
        recipient1 = fixtureJson.readAddress(".addresses.recipient1");
        relayer1 = fixtureJson.readAddress(".addresses.relayer1");
        feeRecipient = fixtureJson.readAddress(".addresses.feeRecipient");
        expectedVault1 = fixtureJson.readAddress(".addresses.vault1");
        expectedVaultZeroFee = fixtureJson.readAddress(".addresses.vaultZeroFee");

        userSalt1 = fixtureJson.readBytes32(".params.userSalt1");
        userSaltZeroFee = fixtureJson.readBytes32(".params.userSaltZeroFee");
        deadline = uint64(fixtureJson.readUint(".params.deadline"));

        pkBlob1Bytes = fixtureJson.readBytes(".keys.pkBlob1Hex");
        pkBlob2Bytes = fixtureJson.readBytes(".keys.pkBlob2Hex");
        pkBlob1Codehash = fixtureJson.readBytes32(".keys.pkBlob1Codehash");
        pkBlob2Codehash = fixtureJson.readBytes32(".keys.pkBlob2Codehash");

        string memory helperHexRaw = vm.readFile("helpers/f1600_170.hex");
        bytes memory helperRuntime = vm.parseBytes(string.concat("0x", _stripWhitespace(helperHexRaw)));
        bytes memory helperInit = abi.encodePacked(
            hex"61",
            uint16(helperRuntime.length),
            hex"8061000b5f395ff3",
            helperRuntime
        );

        vm.startPrank(deployer);

        address deployedHelper;
        assembly ("memory-safe") {
            deployedHelper := create(0, add(helperInit, 32), mload(helperInit))
        }
        f1600Helper = deployedHelper;
        verifier = new MLDSA44Verifier(f1600Helper);
        verifierAdapter = new PQVerifierAdapter(address(verifier), f1600Helper);
        usdg = new TestnetUSDG();
        morphoVault = new TestnetMorphoVaultV2(IERC20(address(usdg)), true);
        morphoAdapter = new MorphoAdapter(address(usdg), address(morphoVault));
        factory = new QapitumVaultFactory(
            address(verifierAdapter),
            address(morphoAdapter),
            feeRecipient,
            1000 // 10.00% fee on realized positive yield
        );
        zeroFeeFactory = new QapitumVaultFactory(
            address(verifierAdapter),
            address(morphoAdapter),
            address(0),
            0
        );

        (pkBlob1Addr,) = factory.deployPkBlob(pkBlob1Bytes);
        (pkBlob2Addr,) = factory.deployPkBlob(pkBlob2Bytes);

        vm.stopPrank();

        // Seed Morpho VaultV2 liquidity pool with 5,000,000 USDG
        address liquidityProvider = address(0x9999);
        usdg.mint(liquidityProvider, 5_000_000_000_000);
        vm.startPrank(liquidityProvider);
        usdg.approve(address(morphoVault), type(uint256).max);
        morphoVault.deposit(5_000_000_000_000, liquidityProvider);
        vm.stopPrank();
    }

    function _deployEnrolledVault1() internal returns (QapitumVault vault) {
        bytes memory enrollSig = fixtureJson.readBytes(".signatures.enrollVault1");
        address vaultAddr = factory.createVault(
            owner1,
            pkBlob1Addr,
            pkBlob1Codehash,
            userSalt1,
            deadline,
            enrollSig
        );
        vault = QapitumVault(vaultAddr);
    }

    function _depositUsdg(QapitumVault vault, address depositor, uint256 assets) internal {
        usdg.mint(depositor, assets);
        vm.startPrank(depositor);
        usdg.approve(address(vault), assets);
        vault.deposit(assets, 1);
        vm.stopPrank();
    }

    function test_DeterministicAddressesMatchTypeScriptSdk() public view {
        assertEq(f1600Helper, fixtureJson.readAddress(".addresses.f1600Helper"));
        assertEq(address(verifier), fixtureJson.readAddress(".addresses.mldsa44Verifier"));
        assertEq(address(verifierAdapter), fixtureJson.readAddress(".addresses.verifierAdapter"));
        assertEq(address(usdg), fixtureJson.readAddress(".addresses.testnetUsdg"));
        assertEq(address(morphoVault), fixtureJson.readAddress(".addresses.testnetMorphoVault"));
        assertEq(address(morphoAdapter), fixtureJson.readAddress(".addresses.morphoAdapter"));
        assertEq(address(factory), fixtureJson.readAddress(".addresses.vaultFactory"));
        assertEq(pkBlob1Addr, fixtureJson.readAddress(".addresses.pkBlob1Addr"));
        assertEq(pkBlob2Addr, fixtureJson.readAddress(".addresses.pkBlob2Addr"));

        (address predicted, bytes32 trDigest) =
            factory.predictVaultAddress(owner1, pkBlob1Addr, pkBlob1Codehash, userSalt1);
        assertEq(predicted, expectedVault1);
        assertEq(trDigest, fixtureJson.readBytes32(".keys.trDigest1"));
    }

    function test_EnrollmentAndDepositIntoMorphoVaultV2WithMaxDepositZero() public {
        assertEq(morphoVault.maxDeposit(expectedVault1), 0);

        QapitumVault vault = _deployEnrolledVault1();
        assertEq(address(vault), expectedVault1);
        assertEq(vault.nonce(), 1);
        assertEq(vault.pkBlob(), pkBlob1Addr);
        assertEq(vault.pkBlobCodehash(), pkBlob1Codehash);

        _depositUsdg(vault, owner1, 1_000_000_000);

        (
            uint256 currentShares,
            uint256 grossAssets,
            uint256 remainingCostBasis,
            uint256 unrealizedGain,
            uint256 estFee,
            uint256 estNet
        ) = vault.positionSummary();

        assertGt(currentShares, 0);
        assertEq(grossAssets, 1_000_000_000);
        assertEq(remainingCostBasis, 1_000_000_000);
        assertEq(unrealizedGain, 0);
        assertEq(estFee, 0);
        assertEq(estNet, 1_000_000_000);
    }

    function test_PositiveYield10PercentFeeAndRelayedWithdrawal() public {
        QapitumVault vault = _deployEnrolledVault1();
        _depositUsdg(vault, owner1, 1_000_000_000); // 1,000 USDG

        // Accrue exact +10% yield across MorphoVault (5,001,000 * 10% = 500,100 USDG)
        usdg.mint(address(morphoVault), 500_100_000_000);

        (, uint256 grossAssets,, uint256 unrealizedGain, uint256 estFee,) = vault.positionSummary();
        assertApproxEqAbs(grossAssets, 1_100_000_000, 2);
        assertApproxEqAbs(unrealizedGain, 100_000_000, 2);
        assertApproxEqAbs(estFee, 10_000_000, 1);

        // 1. Partial withdrawal of 440 USDG gross (400 USDG principal + 40 USDG realized gain -> 4 USDG fee -> 436 USDG net)
        bytes memory sig1 = fixtureJson.readBytes(".signatures.withdraw1PartialYield");
        uint256 gasBefore = gasleft();
        (uint256 netOut1,) = vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 440_000_000,
                recipient: recipient1,
                minNetAssetsOut: 430_000_000,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            sig1
        );
        uint256 withdrawGasUsed = gasBefore - gasleft();
        console2.log("QapitumVault.withdrawAssets (with onchain ML-DSA-44 verify) gas:", withdrawGasUsed);

        assertApproxEqAbs(usdg.balanceOf(feeRecipient), 4_000_000, 1);
        assertApproxEqAbs(netOut1, 436_000_000, 2);
        assertEq(usdg.balanceOf(recipient1), netOut1);
        assertEq(vault.nonce(), 2);

        // 2. Relayed withdrawal (220 USDG gross -> 200 principal + 20 gain -> 2 USDG protocol fee + 1 USDG relayer fee)
        bytes memory sig2 = fixtureJson.readBytes(".signatures.withdraw2Relayed");
        QapitumVault.WithdrawalAuth memory relayedAuth = QapitumVault.WithdrawalAuth({
            amountOrShares: 220_000_000,
            recipient: recipient1,
            minNetAssetsOut: 210_000_000,
            deadline: deadline,
            relayerFeeCap: 1_000_000,
            relayerFee: 1_000_000,
            designatedRelayer: relayer1
        });

        // Unauthorized caller attempting to front-run relayer1 MUST revert
        vm.prank(address(0xBAD));
        vm.expectRevert(
            abi.encodeWithSelector(QapitumVault.UnauthorizedRelayer.selector, address(0xBAD), relayer1)
        );
        vault.withdrawAssets(relayedAuth, sig2);

        // Relayer attempting to charge above signed relayerFeeCap MUST revert
        QapitumVault.WithdrawalAuth memory greedyAuth = QapitumVault.WithdrawalAuth({
            amountOrShares: 220_000_000,
            recipient: recipient1,
            minNetAssetsOut: 210_000_000,
            deadline: deadline,
            relayerFeeCap: 1_000_000,
            relayerFee: 1_000_001,
            designatedRelayer: relayer1
        });
        vm.prank(relayer1);
        vm.expectRevert(
            abi.encodeWithSelector(QapitumVault.RelayerFeeExceedsCap.selector, uint128(1_000_001), uint128(1_000_000))
        );
        vault.withdrawAssets(greedyAuth, sig2);

        // Designated relayer1 submits cleanly
        vm.prank(relayer1);
        (uint256 netOut2,) = vault.withdrawAssets(relayedAuth, sig2);

        assertEq(usdg.balanceOf(relayer1), 1_000_000);
        assertApproxEqAbs(usdg.balanceOf(feeRecipient), 6_000_000, 2);
        assertApproxEqAbs(netOut2, 217_000_000, 2);
    }

    function test_PrincipalLossHighWaterCarryforwardAndRecovery() public {
        QapitumVault vault = _deployEnrolledVault1();
        _depositUsdg(vault, owner1, 1_000_000_000); // 1,000 USDG -> 1000e18 shares

        // Simulate -10% principal loss across MorphoVault
        usdg.burnFromVaultForLossSimulation(address(morphoVault), 500_100_000_000);

        // Redeem half shares (500e18 shares -> 450 USDG gross vs 500 USDG principal -> 50 USDG loss, ZERO fee!)
        bytes memory sigHalf1 = fixtureJson.readBytes(".signatures.redeem1Half");
        uint256 outLoss = vault.redeemShares(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 500_000_000 * 1e12,
                recipient: recipient1,
                minNetAssetsOut: 1,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            sigHalf1
        );

        assertApproxEqAbs(outLoss, 450_000_000, 2);
        assertEq(usdg.balanceOf(feeRecipient), 0); // Strictly ZERO fee on principal loss!
        assertApproxEqAbs(vault.lossCarryforwardAssets(), 50_000_000, 2);
        assertApproxEqAbs(vault.costBasisAssets(), 500_000_000, 2);

        // Morpho recovers strongly so remaining 500e18 shares become worth 610 USDG (+110 USDG above remaining 500 principal)
        usdg.mint(address(morphoVault), 1_600_160_000_000);

        // Redeem remaining 500e18 shares:
        // realizedGain = 110 USDG, lossOffset = 50 USDG -> chargeableGain = 60 USDG -> 10% fee = 6 USDG!
        bytes memory sigHalf2 = fixtureJson.readBytes(".signatures.redeem2RemainingHalf");
        uint256 outRecovery = vault.redeemShares(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 500_000_000 * 1e12,
                recipient: recipient1,
                minNetAssetsOut: 1,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            sigHalf2
        );

        assertApproxEqAbs(usdg.balanceOf(feeRecipient), 6_000_000, 2);
        assertApproxEqAbs(outRecovery, 604_000_000, 5);
        assertEq(vault.lossCarryforwardAssets(), 0);
        assertEq(vault.costBasisAssets(), 0);
        assertEq(vault.trackedShares(), 0);
    }

    function test_ZeroFeeVaultChargesZeroEvenOnHighYield() public {
        bytes memory enrollSig = fixtureJson.readBytes(".signatures.enrollVaultZeroFee");
        address vAddr = zeroFeeFactory.createVault(
            owner1,
            pkBlob1Addr,
            pkBlob1Codehash,
            userSaltZeroFee,
            deadline,
            enrollSig
        );
        QapitumVault zVault = QapitumVault(vAddr);
        _depositUsdg(zVault, owner1, 1_000_000_000);

        // +20% yield
        usdg.mint(address(morphoVault), 1_000_200_000_000);

        bytes memory redeemSig = fixtureJson.readBytes(".signatures.redeemZeroFeeFull");
        uint256 out = zVault.redeemShares(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 1_000_000_000 * 1e12,
                recipient: recipient1,
                minNetAssetsOut: 1,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            redeemSig
        );

        assertApproxEqAbs(out, 1_200_000_000, 5);
        assertEq(zVault.cumulativeFeesPaidAssets(), 0);
    }

    function test_AdversarialSignatureTamperingReplayExpiryAndOwnerBypass() public {
        QapitumVault vault = _deployEnrolledVault1();
        _depositUsdg(vault, owner1, 1_000_000_000);

        bytes memory validSig = fixtureJson.readBytes(".signatures.withdraw1PartialYield");
        QapitumVault.WithdrawalAuth memory validAuth = QapitumVault.WithdrawalAuth({
            amountOrShares: 440_000_000,
            recipient: recipient1,
            minNetAssetsOut: 430_000_000,
            deadline: deadline,
            relayerFeeCap: 0,
            relayerFee: 0,
            designatedRelayer: address(0)
        });

        // 1. Single-bit flip in ML-DSA-44 signature
        bytes memory flippedSig = bytes.concat(validSig);
        flippedSig[123] = bytes1(uint8(flippedSig[123]) ^ 0x01);
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(validAuth, flippedSig);

        // 2. Tampered recipient
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 440_000_000,
                recipient: address(0xDEAD),
                minNetAssetsOut: 430_000_000,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            validSig
        );

        // 3. Tampered amount
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 440_000_001,
                recipient: recipient1,
                minNetAssetsOut: 430_000_000,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            validSig
        );

        // 4. Tampered minNetAssetsOut
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 440_000_000,
                recipient: recipient1,
                minNetAssetsOut: 1,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            validSig
        );

        // 5. Wrong chainId signature
        bytes memory wrongChainSig = fixtureJson.readBytes(".signatures.withdrawWrongChain");
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(validAuth, wrongChainSig);

        // 6. ECDSA OWNER attempting to bypass PQ signature
        vm.prank(owner1);
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(validAuth, new bytes(65));

        // 7. Expired deadline
        vm.warp(deadline + 1);
        vm.expectRevert(
            abi.encodeWithSelector(QapitumVault.AuthorizationExpired.selector, deadline, deadline + 1)
        );
        vault.withdrawAssets(validAuth, validSig);
        vm.warp(1_770_000_000);

        // 8. Morpho temporary illiquidity reverts cleanly without state corruption
        morphoVault.setLiquidityLockBps(10_000);
        vm.expectRevert();
        vault.withdrawAssets(validAuth, validSig);
        assertEq(vault.nonce(), 1);
        morphoVault.setLiquidityLockBps(0);

        // 9. Execute valid withdrawal once, then verify replay fails because vault nonce advanced to 2!
        vault.withdrawAssets(validAuth, validSig);
        assertEq(vault.nonce(), 2);

        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(validAuth, validSig);
    }

    function test_PkBlobValidationRejectsMalformedDegenerateAndNonCanonicalBlobs() public {
        bytes memory shortBlob = new bytes(100);
        vm.expectRevert(QapitumVaultFactory.InvalidPkBlobPayload.selector);
        factory.deployPkBlob(shortBlob);

        bytes memory badPrefix = bytes.concat(pkBlob1Bytes);
        badPrefix[0] = 0x01;
        vm.expectRevert(QapitumVaultFactory.InvalidPkBlobPayload.selector);
        factory.deployPkBlob(badPrefix);

        address etchedBadPrefix = address(0xBEEF01);
        vm.etch(etchedBadPrefix, badPrefix);
        vm.expectRevert(abi.encodeWithSelector(PQVerifierAdapter.InvalidPkBlobPrefix.selector, uint8(1)));
        verifierAdapter.validatePkBlobForRegistration(etchedBadPrefix, etchedBadPrefix.codehash);

        bytes memory zeroT1 = bytes.concat(pkBlob1Bytes);
        for (uint256 i = 65; i < 65 + 4096; ++i) {
            zeroT1[i] = 0x00;
        }
        vm.expectRevert(PQVerifierAdapter.DegenerateZeroT1HatBlob.selector);
        factory.deployPkBlob(zeroT1);

        bytes memory nonCanonical = bytes.concat(pkBlob1Bytes);
        nonCanonical[93] = 0x00;
        nonCanonical[94] = 0x7F;
        nonCanonical[95] = 0xE0;
        nonCanonical[96] = 0x01;
        vm.expectRevert(
            abi.encodeWithSelector(
                PQVerifierAdapter.NonCanonicalPkBlobCoefficient.selector,
                0,
                0,
                8_380_417
            )
        );
        factory.deployPkBlob(nonCanonical);
    }

    function test_PostQuantumKeyRotationInvalidatesOldKeyAndEnablesNewKey() public {
        QapitumVault vault = _deployEnrolledVault1();
        _depositUsdg(vault, owner1, 1_000_000_000);

        bytes memory rotateSig = fixtureJson.readBytes(".signatures.rotateKey1To2");
        vault.rotatePqKey(pkBlob2Addr, pkBlob2Codehash, deadline, 0, address(0), rotateSig);

        assertEq(vault.pkBlob(), pkBlob2Addr);
        assertEq(vault.pkBlobCodehash(), pkBlob2Codehash);
        assertEq(vault.nonce(), 2);

        // Old Key 1 signature at nonce 2 MUST FAIL!
        bytes memory oldKeyNonce2Sig = fixtureJson.readBytes(".signatures.withdraw2Relayed");
        vm.prank(relayer1);
        vm.expectRevert(QapitumVault.InvalidPostQuantumSignature.selector);
        vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 220_000_000,
                recipient: recipient1,
                minNetAssetsOut: 210_000_000,
                deadline: deadline,
                relayerFeeCap: 1_000_000,
                relayerFee: 1_000_000,
                designatedRelayer: relayer1
            }),
            oldKeyNonce2Sig
        );

        // New Key 2 signature at nonce 2 SUCCEEDS!
        bytes memory newKeySig = fixtureJson.readBytes(".signatures.withdrawAfterRotateKey2");
        (uint256 netOut,) = vault.withdrawAssets(
            QapitumVault.WithdrawalAuth({
                amountOrShares: 300_000_000,
                recipient: recipient1,
                minNetAssetsOut: 290_000_000,
                deadline: deadline,
                relayerFeeCap: 0,
                relayerFee: 0,
                designatedRelayer: address(0)
            }),
            newKeySig
        );
        assertApproxEqAbs(netOut, 300_000_000, 2);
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
