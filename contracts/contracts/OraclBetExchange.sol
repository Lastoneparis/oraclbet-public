// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";

/**
 * @title OraclBetExchange
 * @author OraclBet Team
 * @notice Central limit order book (CLOB) exchange for binary prediction markets.
 *         Enables EIP-712 signed order matching, partial fills, position splitting/merging,
 *         and winning redemption with a configurable platform fee.
 * @dev Follows the Polymarket exchange model:
 *      - Makers sign EIP-712 typed orders off-chain
 *      - An operator (or any address) submits matched orders on-chain
 *      - Orders can be partially filled; remaining amounts are tracked
 *      - YES + NO tokens always sum to $1 of collateral (USDC)
 *
 *      Security model:
 *      - ReentrancyGuard on all state-changing external functions
 *      - Pausable for emergency halts (does NOT block redemptions)
 *      - Nonce-based replay protection per maker
 *      - Order expiration timestamps
 *      - Fee capped at 5% (500 basis points)
 */
contract OraclBetExchange is Ownable, Pausable, ReentrancyGuard, EIP712 {
    using SafeERC20 for IERC20;

    // ══════════════════════════════════════════════════════════════
    //                         CONSTANTS
    // ══════════════════════════════════════════════════════════════

    /// @notice Maximum fee rate in basis points (5%).
    uint256 public constant MAX_FEE_BPS = 500;

    /// @notice EIP-712 typehash for Order struct.
    bytes32 public constant ORDER_TYPEHASH = keccak256(
        "Order(address maker,address taker,uint256 tokenId,uint256 makerAmount,uint256 takerAmount,uint256 nonce,uint256 expiration,uint8 side)"
    );

    // ══════════════════════════════════════════════════════════════
    //                          ENUMS
    // ══════════════════════════════════════════════════════════════

    /// @notice Order side — BUY means maker wants to acquire outcome tokens,
    ///         SELL means maker wants to sell outcome tokens for USDC.
    enum Side {
        BUY,  // maker pays USDC, receives outcome tokens
        SELL  // maker pays outcome tokens, receives USDC
    }

    // ══════════════════════════════════════════════════════════════
    //                         STRUCTS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Represents a signed limit order.
     * @param maker        Address that created and signed the order.
     * @param taker        Specific counterparty (address(0) = any taker).
     * @param tokenId      ERC-1155 position ID on the ConditionalTokens contract.
     * @param makerAmount  Amount the maker is willing to give (USDC for BUY, tokens for SELL).
     * @param takerAmount  Amount the maker expects to receive (tokens for BUY, USDC for SELL).
     * @param nonce        Unique per-maker nonce for replay protection.
     * @param expiration   Unix timestamp after which the order is invalid (0 = no expiry).
     * @param side         BUY or SELL.
     * @param signature    ECDSA signature over the EIP-712 typed hash.
     */
    struct Order {
        address maker;
        address taker;
        uint256 tokenId;
        uint256 makerAmount;
        uint256 takerAmount;
        uint256 nonce;
        uint256 expiration;
        Side side;
        bytes signature;
    }

    // ══════════════════════════════════════════════════════════════
    //                       STATE VARIABLES
    // ══════════════════════════════════════════════════════════════

    /// @notice Gnosis ConditionalTokens framework contract.
    IConditionalTokens public immutable conditionalTokens;

    /// @notice USDC collateral token.
    IERC20 public immutable usdc;

    /// @notice Treasury address that receives platform fees.
    address public treasury;

    /// @notice Platform fee in basis points (200 = 2%).
    uint256 public feeBps;

    /// @notice Tracks how much of each order has been filled (orderHash => filled amount).
    mapping(bytes32 => uint256) public orderFills;

    /// @notice Tracks cancelled orders (orderHash => cancelled).
    mapping(bytes32 => bool) public cancelledOrders;

    /// @notice Minimum nonce per maker — all orders with nonce < minNonce are invalid.
    mapping(address => uint256) public minNonce;

    // ══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ══════════════════════════════════════════════════════════════

    /// @notice Emitted when two orders are matched (full or partial fill).
    event OrderMatched(
        bytes32 indexed buyOrderHash,
        bytes32 indexed sellOrderHash,
        address indexed taker,
        uint256 tokenId,
        uint256 usdcAmount,
        uint256 tokenAmount
    );

    /// @notice Emitted when an order is partially or fully filled.
    event OrderFilled(
        bytes32 indexed orderHash,
        address indexed maker,
        address indexed filler,
        uint256 fillAmount,
        uint256 remainingAmount
    );

    /// @notice Emitted when a maker cancels an order.
    event OrderCancelled(bytes32 indexed orderHash, address indexed maker);

    /// @notice Emitted when a maker invalidates all orders below a nonce.
    event NonceIncremented(address indexed maker, uint256 newMinNonce);

    /// @notice Emitted when collateral is split into YES + NO tokens.
    event PositionSplit(
        address indexed user,
        bytes32 indexed conditionId,
        uint256 amount
    );

    /// @notice Emitted when YES + NO tokens are merged back into collateral.
    event PositionMerged(
        address indexed user,
        bytes32 indexed conditionId,
        uint256 amount
    );

    /// @notice Emitted when winning tokens are redeemed for collateral.
    event WinningsRedeemed(
        address indexed redeemer,
        bytes32 indexed conditionId,
        uint256 grossPayout,
        uint256 fee,
        uint256 netPayout
    );

    /// @notice Emitted when the fee rate changes.
    event FeeUpdated(uint256 oldFeeBps, uint256 newFeeBps);

    /// @notice Emitted when the treasury address changes.
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);

    // ══════════════════════════════════════════════════════════════
    //                        CONSTRUCTOR
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Deploy the OraclBet Exchange.
     * @param _conditionalTokens Address of the ConditionalTokens (CTF) contract.
     * @param _usdc              Address of USDC on Polygon.
     * @param _treasury          Address that receives platform fees.
     * @param _feeBps            Initial fee in basis points (e.g. 200 for 2%).
     */
    constructor(
        address _conditionalTokens,
        address _usdc,
        address _treasury,
        uint256 _feeBps
    )
        Ownable(msg.sender)
        EIP712("OraclBetExchange", "1")
    {
        require(_conditionalTokens != address(0), "Exchange: zero CTF");
        require(_usdc != address(0), "Exchange: zero USDC");
        require(_treasury != address(0), "Exchange: zero treasury");
        require(_feeBps <= MAX_FEE_BPS, "Exchange: fee exceeds max");

        conditionalTokens = IConditionalTokens(_conditionalTokens);
        usdc = IERC20(_usdc);
        treasury = _treasury;
        feeBps = _feeBps;
    }

    // ══════════════════════════════════════════════════════════════
    //                     ORDER HASHING (EIP-712)
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Compute the EIP-712 struct hash for an Order.
     * @dev The signature field is NOT included in the hash — it is the signature itself.
     * @param order The order to hash.
     * @return The bytes32 struct hash.
     */
    function hashOrder(Order calldata order) public view returns (bytes32) {
        return _hashTypedDataV4(
            keccak256(
                abi.encode(
                    ORDER_TYPEHASH,
                    order.maker,
                    order.taker,
                    order.tokenId,
                    order.makerAmount,
                    order.takerAmount,
                    order.nonce,
                    order.expiration,
                    uint8(order.side)
                )
            )
        );
    }

    /**
     * @notice Verify that an order's signature is valid and the order is not expired/cancelled.
     * @param order The order to validate.
     * @return orderHash The EIP-712 hash of the order.
     */
    function _validateOrder(Order calldata order) internal view returns (bytes32 orderHash) {
        orderHash = hashOrder(order);

        // Verify signature
        address signer = ECDSA.recover(orderHash, order.signature);
        require(signer == order.maker, "Exchange: invalid signature");

        // Check expiration
        require(
            order.expiration == 0 || block.timestamp <= order.expiration,
            "Exchange: order expired"
        );

        // Check cancellation
        require(!cancelledOrders[orderHash], "Exchange: order cancelled");

        // Check nonce
        require(order.nonce >= minNonce[order.maker], "Exchange: nonce too low");

        // Check amounts
        require(order.makerAmount > 0 && order.takerAmount > 0, "Exchange: zero amount");
    }

    // ══════════════════════════════════════════════════════════════
    //                      ORDER MATCHING
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Match a buy order against a sell order, atomically swapping USDC and outcome tokens.
     * @dev Both orders must reference the same tokenId. The buy order's maker pays USDC and
     *      receives tokens; the sell order's maker pays tokens and receives USDC.
     *      Either order can be partially filled if amounts don't exactly match.
     *
     *      Price compatibility: buyOrder.makerAmount/buyOrder.takerAmount >= sellOrder.takerAmount/sellOrder.makerAmount
     *      (i.e., buyer is willing to pay at least what the seller asks).
     *
     * @param buyOrder  The BUY side order (maker gives USDC, wants tokens).
     * @param sellOrder The SELL side order (maker gives tokens, wants USDC).
     */
    function matchOrders(
        Order calldata buyOrder,
        Order calldata sellOrder
    ) external nonReentrant whenNotPaused {
        // Validate both orders
        bytes32 buyHash = _validateOrder(buyOrder);
        bytes32 sellHash = _validateOrder(sellOrder);

        // Side checks
        require(buyOrder.side == Side.BUY, "Exchange: buy order not BUY");
        require(sellOrder.side == Side.SELL, "Exchange: sell order not SELL");

        // Same token
        require(buyOrder.tokenId == sellOrder.tokenId, "Exchange: token mismatch");

        // Taker restrictions
        require(
            buyOrder.taker == address(0) || buyOrder.taker == sellOrder.maker,
            "Exchange: buy taker mismatch"
        );
        require(
            sellOrder.taker == address(0) || sellOrder.taker == buyOrder.maker,
            "Exchange: sell taker mismatch"
        );

        // Price compatibility check (cross-multiply to avoid division):
        // buyPrice = buyMakerAmount / buyTakerAmount (USDC per token)
        // sellPrice = sellTakerAmount / sellMakerAmount (USDC per token)
        // buyPrice >= sellPrice => buyMakerAmount * sellMakerAmount >= sellTakerAmount * buyTakerAmount
        require(
            buyOrder.makerAmount * sellOrder.makerAmount >= sellOrder.takerAmount * buyOrder.takerAmount,
            "Exchange: price mismatch"
        );

        // Compute remaining fillable amounts
        uint256 buyRemaining = buyOrder.makerAmount - orderFills[buyHash];
        uint256 sellRemaining = sellOrder.makerAmount - orderFills[sellHash];
        require(buyRemaining > 0 && sellRemaining > 0, "Exchange: fully filled");

        // Determine fill amounts at the sell price (seller gets exactly what they ask)
        // tokenAmount = min(sellRemaining, what buyer can afford at sell price)
        uint256 buyerMaxTokens = (buyRemaining * sellOrder.makerAmount) / sellOrder.takerAmount;
        uint256 tokenAmount = sellRemaining < buyerMaxTokens ? sellRemaining : buyerMaxTokens;
        require(tokenAmount > 0, "Exchange: zero fill");

        // USDC amount = tokenAmount * sellPrice = tokenAmount * sellTakerAmount / sellMakerAmount
        uint256 usdcAmount = (tokenAmount * sellOrder.takerAmount) / sellOrder.makerAmount;
        require(usdcAmount > 0, "Exchange: zero usdc fill");

        // Update fill amounts
        orderFills[buyHash] += usdcAmount;
        orderFills[sellHash] += tokenAmount;

        // Atomic transfers:
        // 1. USDC: buyer -> seller
        usdc.safeTransferFrom(buyOrder.maker, sellOrder.maker, usdcAmount);

        // 2. Tokens: seller -> buyer (ERC-1155)
        conditionalTokens.safeTransferFrom(
            sellOrder.maker,
            buyOrder.maker,
            buyOrder.tokenId,
            tokenAmount,
            ""
        );

        emit OrderMatched(
            buyHash,
            sellHash,
            msg.sender,
            buyOrder.tokenId,
            usdcAmount,
            tokenAmount
        );

        emit OrderFilled(
            buyHash,
            buyOrder.maker,
            sellOrder.maker,
            usdcAmount,
            buyOrder.makerAmount - orderFills[buyHash]
        );

        emit OrderFilled(
            sellHash,
            sellOrder.maker,
            buyOrder.maker,
            tokenAmount,
            sellOrder.makerAmount - orderFills[sellHash]
        );
    }

    /**
     * @notice Fill a signed order directly as the counterparty.
     * @dev The caller (msg.sender) acts as taker. For a BUY order, the caller sends tokens
     *      and receives USDC. For a SELL order, the caller sends USDC and receives tokens.
     * @param order      The signed order to fill against.
     * @param fillAmount Amount to fill (in maker's currency: USDC for BUY, tokens for SELL).
     */
    function fillOrder(
        Order calldata order,
        uint256 fillAmount
    ) external nonReentrant whenNotPaused {
        bytes32 orderHash = _validateOrder(order);

        // Taker restriction
        require(
            order.taker == address(0) || order.taker == msg.sender,
            "Exchange: taker mismatch"
        );

        // Remaining capacity
        uint256 remaining = order.makerAmount - orderFills[orderHash];
        require(remaining > 0, "Exchange: fully filled");

        // Cap fill at remaining
        uint256 actualFill = fillAmount > remaining ? remaining : fillAmount;

        // Calculate counterparty amount (proportional)
        uint256 counterAmount = (actualFill * order.takerAmount) / order.makerAmount;
        require(counterAmount > 0, "Exchange: zero counter amount");

        // Update fills
        orderFills[orderHash] += actualFill;

        if (order.side == Side.BUY) {
            // Maker gives USDC (actualFill), taker gives tokens (counterAmount)
            usdc.safeTransferFrom(order.maker, msg.sender, actualFill);
            conditionalTokens.safeTransferFrom(
                msg.sender,
                order.maker,
                order.tokenId,
                counterAmount,
                ""
            );
        } else {
            // Maker gives tokens (actualFill), taker gives USDC (counterAmount)
            conditionalTokens.safeTransferFrom(
                order.maker,
                msg.sender,
                order.tokenId,
                actualFill,
                ""
            );
            usdc.safeTransferFrom(msg.sender, order.maker, counterAmount);
        }

        emit OrderFilled(
            orderHash,
            order.maker,
            msg.sender,
            actualFill,
            order.makerAmount - orderFills[orderHash]
        );
    }

    // ══════════════════════════════════════════════════════════════
    //                   POSITION MANAGEMENT
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Split USDC collateral into YES + NO outcome tokens for a binary market.
     * @dev Caller must have approved this contract to spend `amount` of USDC.
     *      The Exchange approves CTF to pull USDC, then calls splitPosition.
     *      Partition for binary: [1, 2] where 1=YES, 2=NO.
     * @param conditionId The condition (market) to split into.
     * @param amount      Amount of USDC to lock (mints `amount` of each YES and NO token).
     */
    function splitPosition(
        bytes32 conditionId,
        uint256 amount
    ) external nonReentrant whenNotPaused {
        require(amount > 0, "Exchange: zero amount");

        // Pull USDC from caller to this contract
        usdc.safeTransferFrom(msg.sender, address(this), amount);

        // Approve CTF to pull USDC from this contract
        usdc.forceApprove(address(conditionalTokens), amount);

        // Binary partition: YES=1, NO=2
        uint256[] memory partition = new uint256[](2);
        partition[0] = 1; // YES
        partition[1] = 2; // NO

        // Split via CTF — mints YES + NO tokens to this contract
        conditionalTokens.splitPosition(
            usdc,
            bytes32(0), // no parent collection
            conditionId,
            partition,
            amount
        );

        // Transfer minted tokens to the caller
        bytes32 yesCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 1);
        bytes32 noCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 2);
        uint256 yesTokenId = conditionalTokens.getPositionId(address(usdc), yesCollectionId);
        uint256 noTokenId = conditionalTokens.getPositionId(address(usdc), noCollectionId);

        conditionalTokens.safeTransferFrom(address(this), msg.sender, yesTokenId, amount, "");
        conditionalTokens.safeTransferFrom(address(this), msg.sender, noTokenId, amount, "");

        emit PositionSplit(msg.sender, conditionId, amount);
    }

    /**
     * @notice Merge YES + NO tokens back into USDC collateral.
     * @dev Caller must have approved this contract as operator on the CTF (setApprovalForAll).
     *      Burns equal amounts of YES and NO tokens, returns USDC to caller.
     * @param conditionId The condition (market) to merge from.
     * @param amount      Amount of each YES and NO token to burn.
     */
    function mergePositions(
        bytes32 conditionId,
        uint256 amount
    ) external nonReentrant whenNotPaused {
        require(amount > 0, "Exchange: zero amount");

        // Transfer YES + NO tokens from caller to this contract
        bytes32 yesCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 1);
        bytes32 noCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 2);
        uint256 yesTokenId = conditionalTokens.getPositionId(address(usdc), yesCollectionId);
        uint256 noTokenId = conditionalTokens.getPositionId(address(usdc), noCollectionId);

        conditionalTokens.safeTransferFrom(msg.sender, address(this), yesTokenId, amount, "");
        conditionalTokens.safeTransferFrom(msg.sender, address(this), noTokenId, amount, "");

        // Binary partition
        uint256[] memory partition = new uint256[](2);
        partition[0] = 1;
        partition[1] = 2;

        // Merge via CTF — burns tokens, returns USDC to this contract
        conditionalTokens.mergePositions(
            usdc,
            bytes32(0),
            conditionId,
            partition,
            amount
        );

        // Return USDC to caller
        usdc.safeTransfer(msg.sender, amount);

        emit PositionMerged(msg.sender, conditionId, amount);
    }

    /**
     * @notice Redeem winning outcome tokens for USDC after market resolution.
     * @dev Deducts the platform fee and sends it to the treasury.
     *      Redemption is NEVER paused — users must always be able to withdraw winnings.
     * @param conditionId The resolved condition.
     * @param indexSets   Array of index sets to redeem (e.g. [1] for YES, [2] for NO, or [1,2] for both).
     */
    function redeemWinnings(
        bytes32 conditionId,
        uint256[] calldata indexSets
    ) external nonReentrant {
        // Snapshot USDC balance before redemption
        uint256 balanceBefore = usdc.balanceOf(address(this));

        // Transfer tokens from caller to this contract for redemption
        for (uint256 i = 0; i < indexSets.length; i++) {
            bytes32 collectionId = conditionalTokens.getCollectionId(
                bytes32(0),
                conditionId,
                indexSets[i]
            );
            uint256 positionId = conditionalTokens.getPositionId(address(usdc), collectionId);
            uint256 balance = conditionalTokens.balanceOf(msg.sender, positionId);

            if (balance > 0) {
                conditionalTokens.safeTransferFrom(
                    msg.sender,
                    address(this),
                    positionId,
                    balance,
                    ""
                );
            }
        }

        // Redeem via CTF
        conditionalTokens.redeemPositions(
            usdc,
            bytes32(0),
            conditionId,
            indexSets
        );

        // Calculate gross payout
        uint256 balanceAfter = usdc.balanceOf(address(this));
        uint256 grossPayout = balanceAfter - balanceBefore;
        require(grossPayout > 0, "Exchange: nothing to redeem");

        // Deduct fee
        uint256 fee = (grossPayout * feeBps) / 10000;
        uint256 netPayout = grossPayout - fee;

        // Transfer fee to treasury
        if (fee > 0) {
            usdc.safeTransfer(treasury, fee);
        }

        // Transfer net payout to redeemer
        usdc.safeTransfer(msg.sender, netPayout);

        emit WinningsRedeemed(msg.sender, conditionId, grossPayout, fee, netPayout);
    }

    // ══════════════════════════════════════════════════════════════
    //                     ORDER CANCELLATION
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Cancel a specific order. Only the order's maker can cancel.
     * @param order The order to cancel.
     */
    function cancelOrder(Order calldata order) external {
        require(msg.sender == order.maker, "Exchange: not maker");

        bytes32 orderHash = hashOrder(order);
        require(!cancelledOrders[orderHash], "Exchange: already cancelled");

        cancelledOrders[orderHash] = true;

        emit OrderCancelled(orderHash, msg.sender);
    }

    /**
     * @notice Increment the minimum nonce, invalidating all orders with lower nonces.
     * @dev Gas-efficient way to cancel many orders at once.
     * @param newMinNonce The new minimum nonce (must be greater than current).
     */
    function incrementNonce(uint256 newMinNonce) external {
        require(newMinNonce > minNonce[msg.sender], "Exchange: nonce not incremented");
        minNonce[msg.sender] = newMinNonce;

        emit NonceIncremented(msg.sender, newMinNonce);
    }

    // ══════════════════════════════════════════════════════════════
    //                     VIEW FUNCTIONS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Get the remaining fillable amount for an order.
     * @param order The order to query.
     * @return remaining The amount still available to fill.
     */
    function getOrderRemaining(Order calldata order) external view returns (uint256 remaining) {
        bytes32 orderHash = hashOrder(order);

        if (cancelledOrders[orderHash]) return 0;
        if (order.expiration != 0 && block.timestamp > order.expiration) return 0;
        if (order.nonce < minNonce[order.maker]) return 0;

        remaining = order.makerAmount - orderFills[orderHash];
    }

    /**
     * @notice Check if an order is still valid (not expired, cancelled, or fully filled).
     * @param order The order to check.
     * @return valid Whether the order can still be filled.
     */
    function isOrderValid(Order calldata order) external view returns (bool valid) {
        bytes32 orderHash = hashOrder(order);

        if (cancelledOrders[orderHash]) return false;
        if (order.expiration != 0 && block.timestamp > order.expiration) return false;
        if (order.nonce < minNonce[order.maker]) return false;
        if (orderFills[orderHash] >= order.makerAmount) return false;

        // Verify signature
        address signer = ECDSA.recover(orderHash, order.signature);
        return signer == order.maker;
    }

    /**
     * @notice Returns the EIP-712 domain separator.
     * @return The domain separator bytes32.
     */
    function getDomainSeparator() external view returns (bytes32) {
        return _domainSeparatorV4();
    }

    // ══════════════════════════════════════════════════════════════
    //                      ADMIN FUNCTIONS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Update the platform fee rate.
     * @param newFeeBps New fee in basis points (max 500 = 5%).
     */
    function setFee(uint256 newFeeBps) external onlyOwner {
        require(newFeeBps <= MAX_FEE_BPS, "Exchange: fee exceeds max");
        uint256 oldFee = feeBps;
        feeBps = newFeeBps;
        emit FeeUpdated(oldFee, newFeeBps);
    }

    /**
     * @notice Update the treasury address that receives fees.
     * @param newTreasury New treasury address.
     */
    function setTreasury(address newTreasury) external onlyOwner {
        require(newTreasury != address(0), "Exchange: zero treasury");
        address oldTreasury = treasury;
        treasury = newTreasury;
        emit TreasuryUpdated(oldTreasury, newTreasury);
    }

    /**
     * @notice Pause the exchange (blocks new trades, splits, and merges).
     * @dev Redemptions are NOT paused — users can always withdraw winnings.
     */
    function pause() external onlyOwner {
        _pause();
    }

    /**
     * @notice Unpause the exchange.
     */
    function unpause() external onlyOwner {
        _unpause();
    }

    // ══════════════════════════════════════════════════════════════
    //                    ERC-1155 RECEIVER
    // ══════════════════════════════════════════════════════════════

    /// @notice Required to receive ERC-1155 tokens from ConditionalTokens.
    function onERC1155Received(
        address,
        address,
        uint256,
        uint256,
        bytes calldata
    ) external pure returns (bytes4) {
        return this.onERC1155Received.selector;
    }

    /// @notice Required to receive batch ERC-1155 tokens.
    function onERC1155BatchReceived(
        address,
        address,
        uint256[] calldata,
        uint256[] calldata,
        bytes calldata
    ) external pure returns (bytes4) {
        return this.onERC1155BatchReceived.selector;
    }

    /// @notice ERC-165 interface support.
    function supportsInterface(bytes4 interfaceId) external pure returns (bool) {
        return
            interfaceId == 0x4e2312e0 || // ERC-1155 TokenReceiver
            interfaceId == 0x01ffc9a7;    // ERC-165
    }
}
