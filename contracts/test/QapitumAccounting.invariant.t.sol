// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {StdInvariant} from "forge-std/StdInvariant.sol";
import {IPQVerifierAdapter} from "../src/interfaces/IPQVerifierAdapter.sol";
import {MorphoAdapter} from "../src/MorphoAdapter.sol";
import {QapitumVault} from "../src/QapitumVault.sol";
import {QapitumAuthEncoding} from "../src/libraries/QapitumAuthEncoding.sol";
import {TestnetUSDG} from "../src/mocks/TestnetUSDG.sol";
import {TestnetMorphoVaultV2} from "../src/mocks/TestnetMorphoVaultV2.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/// @notice Domain-bound cryptographic harness adapter used strictly for high-throughput
///         stateful accounting invariant fuzzing across random dynamic uint256 amounts.
contract FuzzDomainBoundVerifierAdapter is IPQVerifierAdapter {
    bytes32 public constant SECRET_SIGNER_TAG = keccak256("QAPITUM_FUZZ_SIGNER_SECRET_V1");

    error CodehashMismatch();

    function ALGORITHM_ID() external pure override returns (uint8) {
        return 1;
    }

    function MLDSA44_VERIFIER() external view override returns (address) {
        return address(this);
    }

    function F1600_HELPER() external view override returns (address) {
        return address(this);
    }

    function validatePkBlobForRegistration(address pkBlob, bytes32 expectedCodehash)
        external
        view
        override
        returns (bytes32 trDigest)
    {
        if (pkBlob.codehash != expectedCodehash) {
            revert CodehashMismatch();
        }
        return keccak256(abi.encodePacked(pkBlob));
    }

    function verifyAuthorization(
        address pkBlob,
        bytes32 expectedPkBlobCodehash,
        bytes calldata canonicalMessage,
        bytes calldata signature
    ) external view override returns (bool valid) {
        if (pkBlob.codehash != expectedPkBlobCodehash) {
            return false;
        }
        if (signature.length != 32) return false;
        bytes32 expectedMac = keccak256(
            abi.encodePacked(SECRET_SIGNER_TAG, pkBlob, expectedPkBlobCodehash, canonicalMessage)
        );
        return abi.decode(signature, (bytes32)) == expectedMac;
    }

    function signForFuzzer(
        address pkBlob,
        bytes32 codehash,
        bytes memory canonicalMessage
    ) external pure returns (bytes memory) {
        return abi.encode(keccak256(abi.encodePacked(SECRET_SIGNER_TAG, pkBlob, codehash, canonicalMessage)));
    }
}

contract QapitumAccountingHandler is Test {
    TestnetUSDG public immutable usdg;
    TestnetMorphoVaultV2 public immutable morphoVault;
    QapitumVault public immutable vault;
    FuzzDomainBoundVerifierAdapter public immutable verifierAdapter;
    address public immutable pkBlob;
    bytes32 public immutable pkBlobCodehash;
    address public immutable recipient;
    address public immutable feeRecipient;

    uint256 public totalPrincipalDeposited;
    uint256 public unauthorizedSuccesses;
    uint256 public operationsCount;

    constructor(
        TestnetUSDG _usdg,
        TestnetMorphoVaultV2 _morphoVault,
        QapitumVault _vault,
        FuzzDomainBoundVerifierAdapter _verifierAdapter,
        address _pkBlob,
        bytes32 _pkBlobCodehash,
        address _recipient,
        address _feeRecipient
    ) {
        usdg = _usdg;
        morphoVault = _morphoVault;
        vault = _vault;
        verifierAdapter = _verifierAdapter;
        pkBlob = _pkBlob;
        pkBlobCodehash = _pkBlobCodehash;
        recipient = _recipient;
        feeRecipient = _feeRecipient;
    }

    function deposit(uint256 rawAssets) external {
        uint256 assets = bound(rawAssets, 1_000_000, 500_000_000_000);
        address depositor = address(0xA11CE);
        usdg.mint(depositor, assets);
        vm.startPrank(depositor);
        usdg.approve(address(vault), assets);
        vault.deposit(assets, 1);
        vm.stopPrank();

        totalPrincipalDeposited += assets;
        operationsCount++;
    }

    function accrueYield(uint256 rawBps) external {
        uint256 bps = bound(rawBps, 1, 1500);
        uint256 poolAssets = morphoVault.totalAssets();
        if (poolAssets == 0) return;
        uint256 gain = (poolAssets * bps) / 10_000;
        if (gain > 0) {
            usdg.mint(address(morphoVault), gain);
            operationsCount++;
        }
    }

    function simulateLoss(uint256 rawBps) external {
        uint256 bps = bound(rawBps, 1, 1000);
        uint256 poolAssets = morphoVault.totalAssets();
        if (poolAssets <= 10_000_000) return;
        uint256 loss = (poolAssets * bps) / 10_000;
        if (loss > 0 && loss < poolAssets - 1_000_000) {
            usdg.burnFromVaultForLossSimulation(address(morphoVault), loss);
            operationsCount++;
        }
    }

    function redeemFraction(uint256 rawBps) external {
        uint256 totalShares = morphoVault.balanceOf(address(vault));
        if (totalShares == 0) return;

        uint256 bps = bound(rawBps, 100, 10_000);
        uint256 sharesToRedeem = (totalShares * bps) / 10_000;
        if (sharesToRedeem == 0) return;
        if (morphoVault.previewRedeem(sharesToRedeem) < 10) return;

        uint64 currentNonce = vault.nonce();
        uint64 dl = uint64(block.timestamp + 3600);

        QapitumVault.WithdrawalAuth memory auth = QapitumVault.WithdrawalAuth({
            amountOrShares: sharesToRedeem,
            recipient: recipient,
            minNetAssetsOut: 1,
            deadline: dl,
            relayerFeeCap: 0,
            relayerFee: 0,
            designatedRelayer: address(0)
        });

        bytes memory canonicalMsg = QapitumAuthEncoding.encode(
            QapitumAuthEncoding.AuthPayload({
                chainId: block.chainid,
                vault: address(vault),
                action: QapitumAuthEncoding.ACTION_REDEEM_SHARES,
                strategyAddress: address(morphoVault),
                protocolFeeBps: vault.FEE_BPS(),
                targetAddress: address(usdg),
                primaryAmount: sharesToRedeem,
                recipient: recipient,
                minOutput: 1,
                nonce: currentNonce,
                deadline: dl,
                relayerFeeCap: 0,
                designatedRelayer: address(0)
            })
        );

        bytes memory sig = verifierAdapter.signForFuzzer(pkBlob, pkBlobCodehash, canonicalMsg);
        vault.redeemShares(auth, sig);
        operationsCount++;
    }

    function attemptUnauthorizedBypass(uint256 badSigSeed) external {
        uint256 totalShares = morphoVault.balanceOf(address(vault));
        if (totalShares == 0) return;

        QapitumVault.WithdrawalAuth memory auth = QapitumVault.WithdrawalAuth({
            amountOrShares: totalShares,
            recipient: address(0xBAD),
            minNetAssetsOut: 1,
            deadline: uint64(block.timestamp + 3600),
            relayerFeeCap: 0,
            relayerFee: 0,
            designatedRelayer: address(0)
        });

        vm.prank(vault.OWNER());
        try vault.redeemShares(auth, abi.encode(keccak256(abi.encode(badSigSeed)))) {
            unauthorizedSuccesses++;
        } catch {}
    }
}

contract QapitumAccountingInvariantTest is StdInvariant, Test {
    TestnetUSDG internal usdg;
    TestnetMorphoVaultV2 internal morphoVault;
    MorphoAdapter internal morphoAdapter;
    FuzzDomainBoundVerifierAdapter internal verifierAdapter;
    QapitumVault internal vault;
    QapitumAccountingHandler internal handler;

    address internal recipient = address(0xB0B1);
    address internal feeRecipient = address(0xFEE1);

    function setUp() public {
        vm.chainId(31337);
        vm.warp(1_770_000_000);

        usdg = new TestnetUSDG();
        morphoVault = new TestnetMorphoVaultV2(IERC20(address(usdg)), true);
        morphoAdapter = new MorphoAdapter(address(usdg), address(morphoVault));
        verifierAdapter = new FuzzDomainBoundVerifierAdapter();

        address lp = address(0x9999);
        usdg.mint(lp, 1_000_000_000_000);
        vm.startPrank(lp);
        usdg.approve(address(morphoVault), type(uint256).max);
        morphoVault.deposit(1_000_000_000_000, lp);
        vm.stopPrank();

        address dummyPkBlob = address(0xB10B);
        vm.etch(dummyPkBlob, hex"0011223344");
        bytes32 codehash = dummyPkBlob.codehash;

        vault = new QapitumVault(
            address(0xA11CE),
            address(verifierAdapter),
            address(morphoAdapter),
            dummyPkBlob,
            codehash,
            keccak256(abi.encodePacked(dummyPkBlob)),
            feeRecipient,
            1000
        );

        handler = new QapitumAccountingHandler(
            usdg,
            morphoVault,
            vault,
            verifierAdapter,
            dummyPkBlob,
            codehash,
            recipient,
            feeRecipient
        );

        targetContract(address(handler));
    }

    function invariant_ZeroUnauthorizedWithdrawals() public view {
        assertEq(handler.unauthorizedSuccesses(), 0);
    }

    function invariant_FeeNeverChargedOnPrincipalOrUnrecoveredLoss() public view {
        uint256 feesPaid = vault.cumulativeFeesPaidAssets();
        uint256 realizedGains = vault.cumulativeRealizedGainAssets();

        assertEq(usdg.balanceOf(feeRecipient), feesPaid);
        assertLe(feesPaid, (realizedGains * vault.FEE_BPS()) / 10_000);
    }

    function invariant_EmptyVaultHasZeroCostBasis() public view {
        if (morphoVault.balanceOf(address(vault)) == 0) {
            assertEq(vault.trackedShares(), 0);
            assertEq(vault.costBasisAssets(), 0);
        }
    }

    function invariant_NoStrandedIdleUsdgInVaultOrAdapter() public view {
        assertEq(usdg.balanceOf(address(vault)), 0);
        assertEq(usdg.balanceOf(address(morphoAdapter)), 0);
        assertEq(morphoVault.balanceOf(address(morphoAdapter)), 0);
    }
}
