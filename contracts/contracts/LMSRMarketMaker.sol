// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/Pausable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "./interfaces/IConditionalTokens.sol";
import "./libraries/LMSRMath.sol";

/**
 * @title LMSRMarketMaker
 * @notice Automated Market Maker for binary prediction markets using LMSR pricing.
 *
 * Each market is identified by a ConditionalTokens conditionId and has its own
 * pool with YES/NO quantities and a liquidity parameter b.
 *
 * Collateral is USDC (6 decimals). Outcome shares use 18 decimals.
 */
contract LMSRMarketMaker is ReentrancyGuard, Ownable, Pausable {
    using SafeERC20 for IERC20;

    // ──────────────────────────────────────────────
    //  Types
    // ──────────────────────────────────────────────

    struct Pool {
        uint256 yesPool;     // 18 decimals
        uint256 noPool;      // 18 decimals
        uint256 b;           // liquidity parameter, 18 decimals
        uint256 volume;      // total volume in USDC (6 decimals)
        uint256 numTraders;  // unique trader count
        bool active;
    }

    // ──────────────────────────────────────────────
    //  State
    // ──────────────────────────────────────────────

    IERC20 public collateralToken;              // USDC
    IConditionalTokens public conditionalTokens;

    /// @notice conditionId => Pool
    mapping(bytes32 => Pool) public pools;

    /// @notice conditionId => trader => hasTraded
    mapping(bytes32 => mapping(address => bool)) public hasTraded;

    // ──────────────────────────────────────────────
    //  Events
    // ──────────────────────────────────────────────

    event PoolCreated(
        bytes32 indexed conditionId,
        uint256 liquidityParam,
        uint256 initialLiquidity
    );

    event Buy(
        bytes32 indexed conditionId,
        address indexed buyer,
        uint256 outcomeIndex,
        uint256 shares,
        uint256 cost
    );

    event Sell(
        bytes32 indexed conditionId,
        address indexed seller,
        uint256 outcomeIndex,
        uint256 shares,
        uint256 proceeds
    );

    event LiquidityAdded(
        bytes32 indexed conditionId,
        uint256 amount
    );

    event PoolDeactivated(bytes32 indexed conditionId);

    // ──────────────────────────────────────────────
    //  Errors
    // ──────────────────────────────────────────────

    error PoolAlreadyExists();
    error PoolNotActive();
    error InvalidOutcome();
    error SlippageExceeded();
    error InsufficientProceeds();
    error ZeroAmount();
    error InsufficientShares();
    error InsufficientPoolLiquidity();

    // ──────────────────────────────────────────────
    //  Constructor
    // ──────────────────────────────────────────────

    constructor(
        address _collateralToken,
        address _conditionalTokens
    ) Ownable(msg.sender) {
        require(_collateralToken != address(0), "AMM: zero collateral");
        require(_conditionalTokens != address(0), "AMM: zero CT");
        collateralToken = IERC20(_collateralToken);
        conditionalTokens = IConditionalTokens(_conditionalTokens);
    }

    // ──────────────────────────────────────────────
    //  Pool Management
    // ──────────────────────────────────────────────

    /**
     * @notice Create a new AMM pool for a market.
     * @param conditionId       ConditionalTokens condition ID
     * @param liquidityParam    LMSR b parameter (18 decimals)
     * @param initialLiquidity  USDC to seed the pool (6 decimals)
     */
    function createPool(
        bytes32 conditionId,
        uint256 liquidityParam,
        uint256 initialLiquidity
    ) external onlyOwner {
        if (pools[conditionId].active) revert PoolAlreadyExists();
        if (liquidityParam == 0) revert ZeroAmount();
        if (initialLiquidity == 0) revert ZeroAmount();

        // Pull USDC from owner
        collateralToken.safeTransferFrom(msg.sender, address(this), initialLiquidity);

        // Convert initial liquidity from USDC (6 dec) to share-scale (18 dec)
        // initialLiquidity USDC → shares: initialLiquidity * 1e12
        uint256 initialShares = initialLiquidity * 1e12;

        // Split collateral into YES + NO tokens via ConditionalTokens
        uint256[] memory partition = _binaryPartition();
        collateralToken.forceApprove(address(conditionalTokens), initialLiquidity);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            initialLiquidity
        );

        // Initialize pool with equal YES and NO quantities
        pools[conditionId] = Pool({
            yesPool: initialShares,
            noPool: initialShares,
            b: liquidityParam,
            volume: 0,
            numTraders: 0,
            active: true
        });

        emit PoolCreated(conditionId, liquidityParam, initialLiquidity);
    }

    /**
     * @notice Add liquidity to an existing pool (increases both sides equally).
     * @param conditionId  Market condition ID
     * @param amount       USDC to add (6 decimals)
     */
    function addLiquidity(
        bytes32 conditionId,
        uint256 amount
    ) external onlyOwner {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();
        if (amount == 0) revert ZeroAmount();

        collateralToken.safeTransferFrom(msg.sender, address(this), amount);

        // Split into conditional tokens
        uint256[] memory partition = _binaryPartition();
        collateralToken.forceApprove(address(conditionalTokens), amount);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            amount
        );

        uint256 shares = amount * 1e12;
        pool.yesPool += shares;
        pool.noPool += shares;

        emit LiquidityAdded(conditionId, amount);
    }

    // ──────────────────────────────────────────────
    //  Trading
    // ──────────────────────────────────────────────

    /**
     * @notice Buy outcome tokens via the AMM.
     * @param conditionId    Market condition ID
     * @param outcomeIndex   0 = YES, 1 = NO
     * @param maxCost        Maximum USDC willing to pay (slippage protection, 6 dec)
     * @return sharesBought  Number of shares received (18 decimals)
     */
    function buy(
        bytes32 conditionId,
        uint256 outcomeIndex,
        uint256 maxCost
    ) external nonReentrant whenNotPaused returns (uint256 sharesBought) {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();
        if (outcomeIndex > 1) revert InvalidOutcome();
        if (maxCost == 0) revert ZeroAmount();

        bool isBuyYes = (outcomeIndex == 0);

        // Calculate shares for the given maxCost budget
        sharesBought = LMSRMath.sharesForAmount(
            pool.yesPool,
            pool.noPool,
            pool.b,
            isBuyYes,
            maxCost
        );

        if (sharesBought == 0) revert ZeroAmount();

        // Calculate actual cost for these shares
        uint256 actualCost = LMSRMath.calcBuyCost(
            pool.yesPool,
            pool.noPool,
            pool.b,
            isBuyYes,
            sharesBought
        );

        if (actualCost > maxCost) revert SlippageExceeded();

        // Pull USDC from buyer
        collateralToken.safeTransferFrom(msg.sender, address(this), actualCost);

        // Split collateral into YES + NO tokens
        uint256[] memory partition = _binaryPartition();
        collateralToken.forceApprove(address(conditionalTokens), actualCost);
        conditionalTokens.splitPosition(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            actualCost
        );

        // Transfer the wanted outcome tokens to the buyer.
        // ConditionalTokens balances are denominated in collateral units (6 dec),
        // so we transfer `actualCost` worth of outcome tokens.
        uint256 wantedIndexSet = isBuyYes ? 1 : 2;
        bytes32 collectionId = conditionalTokens.getCollectionId(
            bytes32(0),
            conditionId,
            wantedIndexSet
        );
        uint256 positionId = conditionalTokens.getPositionId(
            address(collateralToken),
            collectionId
        );
        conditionalTokens.safeTransferFrom(
            address(this),
            msg.sender,
            positionId,
            actualCost,   // CT tokens are in collateral (6-dec) units
            ""
        );

        // Update pool state
        if (isBuyYes) {
            pool.yesPool += sharesBought;
        } else {
            pool.noPool += sharesBought;
        }

        pool.volume += actualCost;

        if (!hasTraded[conditionId][msg.sender]) {
            hasTraded[conditionId][msg.sender] = true;
            pool.numTraders++;
        }

        emit Buy(conditionId, msg.sender, outcomeIndex, sharesBought, actualCost);
    }

    /**
     * @notice Sell outcome tokens back to the AMM.
     * @param conditionId    Market condition ID
     * @param outcomeIndex   0 = YES, 1 = NO
     * @param sharesToSell   Number of shares to sell (18 decimals)
     * @param minProceeds    Minimum acceptable USDC proceeds (slippage protection, 6 dec)
     * @return proceeds      USDC received (6 decimals)
     */
    function sell(
        bytes32 conditionId,
        uint256 outcomeIndex,
        uint256 sharesToSell,
        uint256 minProceeds
    ) external nonReentrant whenNotPaused returns (uint256 proceeds) {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();
        if (outcomeIndex > 1) revert InvalidOutcome();
        if (sharesToSell == 0) revert ZeroAmount();

        bool isSellYes = (outcomeIndex == 0);

        // Calculate proceeds
        proceeds = LMSRMath.calcSellProceeds(
            pool.yesPool,
            pool.noPool,
            pool.b,
            isSellYes,
            sharesToSell
        );

        if (proceeds < minProceeds) revert InsufficientProceeds();

        // Transfer outcome tokens from seller to this contract.
        // CT tokens are in collateral units (6 dec), so convert sharesToSell (18 dec).
        uint256 ctAmount = sharesToSell / 1e12;
        uint256 indexSet = isSellYes ? 1 : 2;
        bytes32 collectionId = conditionalTokens.getCollectionId(
            bytes32(0),
            conditionId,
            indexSet
        );
        uint256 positionId = conditionalTokens.getPositionId(
            address(collateralToken),
            collectionId
        );
        conditionalTokens.safeTransferFrom(
            msg.sender,
            address(this),
            positionId,
            ctAmount,    // CT tokens are in collateral (6-dec) units
            ""
        );

        // Merge matching YES+NO tokens back to USDC to fund the payout.
        // The AMM holds the opposite-side tokens from previous buys.
        // After receiving the sold tokens, merge `ctAmount` of each side.
        uint256[] memory partition = _binaryPartition();
        conditionalTokens.mergePositions(
            collateralToken,
            bytes32(0),
            conditionId,
            partition,
            ctAmount
        );

        // Send USDC proceeds to seller
        collateralToken.safeTransfer(msg.sender, proceeds);

        // Update pool state with explicit underflow check
        if (isSellYes) {
            if (sharesToSell > pool.yesPool) revert InsufficientPoolLiquidity();
            pool.yesPool -= sharesToSell;
        } else {
            if (sharesToSell > pool.noPool) revert InsufficientPoolLiquidity();
            pool.noPool -= sharesToSell;
        }

        pool.volume += proceeds;

        if (!hasTraded[conditionId][msg.sender]) {
            hasTraded[conditionId][msg.sender] = true;
            pool.numTraders++;
        }

        emit Sell(conditionId, msg.sender, outcomeIndex, sharesToSell, proceeds);
    }

    // ──────────────────────────────────────────────
    //  View Functions
    // ──────────────────────────────────────────────

    /**
     * @notice Get current YES and NO prices for a market.
     * @param conditionId Market condition ID
     * @return yesPrice   YES price (0..1e18)
     * @return noPrice    NO price  (0..1e18)
     */
    function getPrice(
        bytes32 conditionId
    ) external view returns (uint256 yesPrice, uint256 noPrice) {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();

        yesPrice = LMSRMath.getYesPrice(pool.yesPool, pool.noPool, pool.b);
        noPrice = 1e18 - yesPrice;
    }

    /**
     * @notice Calculate cost to buy a number of shares.
     * @param conditionId  Market condition ID
     * @param outcomeIndex 0 = YES, 1 = NO
     * @param shares       Shares to buy (18 decimals)
     * @return cost        Cost in USDC (6 decimals)
     */
    function calcBuyCost(
        bytes32 conditionId,
        uint256 outcomeIndex,
        uint256 shares
    ) external view returns (uint256 cost) {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();
        if (outcomeIndex > 1) revert InvalidOutcome();

        cost = LMSRMath.calcBuyCost(
            pool.yesPool,
            pool.noPool,
            pool.b,
            outcomeIndex == 0,
            shares
        );
    }

    /**
     * @notice Calculate proceeds from selling shares.
     * @param conditionId  Market condition ID
     * @param outcomeIndex 0 = YES, 1 = NO
     * @param shares       Shares to sell (18 decimals)
     * @return proceeds    Proceeds in USDC (6 decimals)
     */
    function calcSellProceeds(
        bytes32 conditionId,
        uint256 outcomeIndex,
        uint256 shares
    ) external view returns (uint256 proceeds) {
        Pool storage pool = pools[conditionId];
        if (!pool.active) revert PoolNotActive();
        if (outcomeIndex > 1) revert InvalidOutcome();

        proceeds = LMSRMath.calcSellProceeds(
            pool.yesPool,
            pool.noPool,
            pool.b,
            outcomeIndex == 0,
            shares
        );
    }

    // ──────────────────────────────────────────────
    //  Admin
    // ──────────────────────────────────────────────

    /**
     * @notice Pause all trading.
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause trading.
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    /**
     * @notice Deactivate a pool (e.g. after market resolution).
     * @param conditionId Market condition ID
     */
    function deactivatePool(bytes32 conditionId) external onlyOwner {
        pools[conditionId].active = false;
        emit PoolDeactivated(conditionId);
    }

    /**
     * @notice Emergency withdraw of stuck collateral.
     * @param to     Recipient address
     * @param amount Amount to withdraw (6 decimals)
     */
    function emergencyWithdraw(
        address to,
        uint256 amount
    ) external onlyOwner {
        require(to != address(0), "AMM: zero address");
        collateralToken.safeTransfer(to, amount);
    }

    /**
     * @notice Emergency withdraw of stuck ERC-1155 conditional tokens.
     * @param to     Recipient address
     * @param id     Token ID
     * @param amount Amount to withdraw
     */
    function emergencyWithdrawERC1155(
        address to,
        uint256 id,
        uint256 amount
    ) external onlyOwner {
        require(to != address(0), "AMM: zero address");
        conditionalTokens.safeTransferFrom(address(this), to, id, amount, "");
    }

    // ──────────────────────────────────────────────
    //  ERC1155 Receiver
    // ──────────────────────────────────────────────

    /**
     * @notice Accept ERC1155 token transfers (required for ConditionalTokens).
     */
    function onERC1155Received(
        address,
        address,
        uint256,
        uint256,
        bytes calldata
    ) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    function onERC1155BatchReceived(
        address,
        address,
        uint256[] calldata,
        uint256[] calldata,
        bytes calldata
    ) external pure returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }

    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return
            interfaceId == 0x01ffc9a7 || // ERC165
            interfaceId == 0x4e2312e0;    // ERC1155TokenReceiver
    }

    // ──────────────────────────────────────────────
    //  Internal
    // ──────────────────────────────────────────────

    /**
     * @dev Returns [1, 2] for binary YES/NO partition.
     */
    function _binaryPartition() private pure returns (uint256[] memory) {
        uint256[] memory partition = new uint256[](2);
        partition[0] = 1; // YES
        partition[1] = 2; // NO
        return partition;
    }
}
