import { parseAbi } from "viem";

export const QAPITUM_VAULT_FACTORY_ABI = parseAbi([
  "function VERIFIER_ADAPTER() view returns (address)",
  "function MORPHO_ADAPTER() view returns (address)",
  "function ASSET() view returns (address)",
  "function DEFAULT_FEE_RECIPIENT() view returns (address)",
  "function DEFAULT_FEE_BPS() view returns (uint16)",
  "function isQapitumVault(address vault) view returns (bool)",
  "function deployPkBlob(bytes blobBytes) returns (address pkBlobAddr, bytes32 codehash)",
  "function predictVaultAddress(address owner, address pkBlob, bytes32 pkBlobCodehash, bytes32 userSalt) view returns (address predicted, bytes32 trDigest)",
  "function createVault(address owner, address pkBlob, bytes32 pkBlobCodehash, bytes32 userSalt, uint64 deadline, bytes enrollmentPqSignature) returns (address vaultAddress)",
  "function getVaultsByOwner(address owner) view returns (address[])",
  "function totalVaults() view returns (uint256)",
  "function vaultAt(uint256 index) view returns (address)",
  "event PkBlobDeployed(address indexed deployer, address indexed pkBlob, bytes32 codehash)",
  "event VaultCreated(address indexed owner, address indexed vault, address indexed pkBlob, bytes32 pkBlobCodehash, bytes32 trDigest, address feeRecipient, uint16 feeBps)"
]);

export const QAPITUM_VAULT_ABI = parseAbi([
  "function OWNER() view returns (address)",
  "function FACTORY() view returns (address)",
  "function VERIFIER_ADAPTER() view returns (address)",
  "function MORPHO_ADAPTER() view returns (address)",
  "function ASSET() view returns (address)",
  "function MORPHO_VAULT() view returns (address)",
  "function FEE_RECIPIENT() view returns (address)",
  "function FEE_BPS() view returns (uint16)",
  "function pkBlob() view returns (address)",
  "function pkBlobCodehash() view returns (bytes32)",
  "function trDigest() view returns (bytes32)",
  "function nonce() view returns (uint64)",
  "function trackedShares() view returns (uint256)",
  "function costBasisAssets() view returns (uint256)",
  "function lossCarryforwardAssets() view returns (uint256)",
  "function cumulativeDepositedAssets() view returns (uint256)",
  "function cumulativeWithdrawnNetAssets() view returns (uint256)",
  "function cumulativeRealizedGainAssets() view returns (uint256)",
  "function cumulativeRealizedLossAssets() view returns (uint256)",
  "function cumulativeFeesPaidAssets() view returns (uint256)",
  "function positionSummary() view returns (uint256 currentShares, uint256 grossPositionAssets, uint256 remainingCostBasisAssets, uint256 unrealizedGainAssets, uint256 estimatedFeeOnFullExit, uint256 estimatedNetPositionAssets)",
  "function deposit(uint256 assets, uint256 minSharesOut) returns (uint256 sharesMinted)",
  "function withdrawAssets((uint256 amountOrShares, address recipient, uint256 minNetAssetsOut, uint64 deadline, uint128 relayerFeeCap, uint128 relayerFee, address designatedRelayer) auth, bytes pqSignature) returns (uint256 netAssetsOut, uint256 sharesBurned)",
  "function redeemShares((uint256 amountOrShares, address recipient, uint256 minNetAssetsOut, uint64 deadline, uint128 relayerFeeCap, uint128 relayerFee, address designatedRelayer) auth, bytes pqSignature) returns (uint256 netAssetsOut)",
  "function rotatePqKey(address newPkBlob, bytes32 newPkBlobCodehash, uint64 deadline, uint128 relayerFeeCap, address designatedRelayer, bytes currentKeyPqSignature)",
  "event Deposited(address indexed caller, uint256 assetsSupplied, uint256 sharesMinted, uint256 newCostBasisAssets, uint256 newTrackedShares)",
  "event Withdrawn(uint64 indexed usedNonce, address indexed recipient, address indexed submitter, uint256 sharesBurned, uint256 grossAssetsOut, uint256 principalPortion, uint256 realizedGain, uint256 realizedLoss, uint256 protocolFee, uint256 relayerFee, uint256 netAssetsToRecipient)",
  "event PqKeyRotated(uint64 indexed usedNonce, address indexed oldPkBlob, address indexed newPkBlob, bytes32 newPkBlobCodehash, bytes32 newTrDigest)"
]);

export const MORPHO_ADAPTER_ABI = parseAbi([
  "function ASSET() view returns (address)",
  "function MORPHO_VAULT() view returns (address)",
  "function previewSupply(uint256 assets) view returns (uint256)",
  "function previewRedeemShares(uint256 shares) view returns (uint256)"
]);

export const PQ_VERIFIER_ADAPTER_ABI = parseAbi([
  "function ALGORITHM_ID() view returns (uint8)",
  "function MLDSA44_VERIFIER() view returns (address)",
  "function F1600_HELPER() view returns (address)",
  "function F1600_CODEHASH() view returns (bytes32)",
  "function validatePkBlobForRegistration(address pkBlob, bytes32 expectedCodehash) view returns (bytes32 trDigest)",
  "function verifyAuthorization(address pkBlob, bytes32 expectedCodehash, bytes canonicalMessage, bytes signature) view returns (bool)"
]);

export const ERC20_READ_WRITE_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address account) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function approve(address spender, uint256 value) returns (bool)"
]);

export const TESTNET_USDG_ABI = parseAbi([
  "function mint(address to, uint256 amount)"
]);

export const MORPHO_VAULT_V2_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function asset() view returns (address)",
  "function totalAssets() view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address account) view returns (uint256)",
  "function convertToAssets(uint256 shares) view returns (uint256)",
  "function convertToShares(uint256 assets) view returns (uint256)",
  "function previewDeposit(uint256 assets) view returns (uint256)",
  "function previewWithdraw(uint256 assets) view returns (uint256)",
  "function previewRedeem(uint256 shares) view returns (uint256)",
  "function deposit(uint256 assets, address receiver) returns (uint256 shares)",
  "function withdraw(uint256 assets, address receiver, address owner) returns (uint256 shares)",
  "function redeem(uint256 shares, address receiver, address owner) returns (uint256 assets)",
  "event Deposit(address indexed sender, address indexed owner, uint256 assets, uint256 shares)",
  "event Withdraw(address indexed sender, address indexed receiver, address indexed owner, uint256 assets, uint256 shares)"
]);
