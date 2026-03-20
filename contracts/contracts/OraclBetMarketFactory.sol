// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IConditionalTokens} from "./interfaces/IConditionalTokens.sol";
import {IUmaOOv3} from "./interfaces/IUmaOOv3.sol";

/**
 * @title OraclBetMarketFactory
 * @author OraclBet Team
 * @notice Factory contract for creating binary prediction markets on the OraclBet platform.
 *         Each market is a condition on the Gnosis ConditionalTokens framework, linked to
 *         UMA's Optimistic Oracle V3 for decentralized resolution.
 *
 * @dev Market lifecycle:
 *      1. Admin calls createMarket() — prepares CTF condition, stores metadata
 *      2. Users trade via OraclBetExchange (off-chain CLOB order matching)
 *      3. At expiry, anyone can call requestResolution() — asserts outcome on UMA OOv3
 *      4. After UMA liveness, resolveMarket() settles the CTF condition
 *      5. Users redeem winning tokens via OraclBetExchange.redeemWinnings()
 */
contract OraclBetMarketFactory is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ══════════════════════════════════════════════════════════════
    //                         STRUCTS
    // ══════════════════════════════════════════════════════════════

    /// @notice On-chain representation of a prediction market.
    struct Market {
        bytes32 conditionId;       // CTF condition identifier
        bytes32 questionId;        // Unique question identifier
        address oracle;            // Address authorized to resolve (this contract)
        uint256 expiry;            // Unix timestamp when market closes for trading
        bool resolved;             // Whether the market has been resolved
        bool active;               // Whether the market is open for trading
        string question;           // Human-readable market question
        bytes32 assertionId;       // UMA OOv3 assertion ID (0 if not yet requested)
        uint256 yesTokenId;        // ERC-1155 token ID for YES outcome
        uint256 noTokenId;         // ERC-1155 token ID for NO outcome
    }

    // ══════════════════════════════════════════════════════════════
    //                      STATE VARIABLES
    // ══════════════════════════════════════════════════════════════

    /// @notice Gnosis ConditionalTokens framework.
    IConditionalTokens public immutable conditionalTokens;

    /// @notice UMA Optimistic Oracle V3.
    IUmaOOv3 public immutable umaOracle;

    /// @notice USDC collateral token.
    IERC20 public immutable usdc;

    /// @notice UMA assertion liveness period in seconds (default: 2 hours).
    uint64 public assertionLiveness = 7200;

    /// @notice UMA bond amount in USDC (default: 10 USDC = 10e6).
    uint256 public assertionBond = 10e6;

    /// @notice Total number of markets created.
    uint256 public marketCount;

    /// @notice Market data by ID (1-indexed).
    mapping(uint256 => Market) public markets;

    /// @notice Map conditionId to marketId for reverse lookup.
    mapping(bytes32 => uint256) public conditionToMarketId;

    /// @notice Map UMA assertionId to marketId for callback processing.
    mapping(bytes32 => uint256) public assertionToMarketId;

    /// @notice Addresses authorized to create markets (in addition to owner).
    mapping(address => bool) public authorizedCreators;

    // ══════════════════════════════════════════════════════════════
    //                          EVENTS
    // ══════════════════════════════════════════════════════════════

    /// @notice Emitted when a new market is created.
    event MarketCreated(
        uint256 indexed marketId,
        bytes32 indexed conditionId,
        bytes32 indexed questionId,
        string question,
        address oracle,
        uint256 expiry,
        uint256 yesTokenId,
        uint256 noTokenId
    );

    /// @notice Emitted when a market is deactivated (paused for trading).
    event MarketDeactivated(uint256 indexed marketId);

    /// @notice Emitted when resolution is requested via UMA OOv3.
    event ResolutionRequested(
        uint256 indexed marketId,
        bytes32 indexed assertionId,
        address indexed requester
    );

    /// @notice Emitted when a market is resolved (CTF condition settled).
    event MarketResolved(
        uint256 indexed marketId,
        bytes32 indexed conditionId,
        bool yesWins
    );

    /// @notice Emitted when assertion liveness is updated.
    event AssertionLivenessUpdated(uint64 oldLiveness, uint64 newLiveness);

    /// @notice Emitted when assertion bond is updated.
    event AssertionBondUpdated(uint256 oldBond, uint256 newBond);

    /// @notice Emitted when a creator authorization changes.
    event CreatorAuthorizationUpdated(address indexed creator, bool authorized);

    // ══════════════════════════════════════════════════════════════
    //                       MODIFIERS
    // ══════════════════════════════════════════════════════════════

    /// @notice Restricts to owner or authorized creators.
    modifier onlyAuthorized() {
        require(
            msg.sender == owner() || authorizedCreators[msg.sender],
            "Factory: not authorized"
        );
        _;
    }

    // ══════════════════════════════════════════════════════════════
    //                       CONSTRUCTOR
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Deploy the OraclBet Market Factory.
     * @param _conditionalTokens Address of the ConditionalTokens (CTF) contract.
     * @param _umaOracle         Address of UMA's Optimistic Oracle V3 on Polygon.
     * @param _usdc              Address of USDC on Polygon.
     */
    constructor(
        address _conditionalTokens,
        address _umaOracle,
        address _usdc
    ) Ownable(msg.sender) {
        require(_conditionalTokens != address(0), "Factory: zero CTF");
        require(_umaOracle != address(0), "Factory: zero UMA");
        require(_usdc != address(0), "Factory: zero USDC");

        conditionalTokens = IConditionalTokens(_conditionalTokens);
        umaOracle = IUmaOOv3(_umaOracle);
        usdc = IERC20(_usdc);
    }

    // ══════════════════════════════════════════════════════════════
    //                     MARKET CREATION
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Create a new binary prediction market.
     * @dev Prepares a CTF condition with this contract as the oracle (so we can report payouts
     *      after UMA resolution). The questionId is derived deterministically from the question
     *      string and market count to ensure uniqueness.
     *
     * @param question   Human-readable market question (e.g. "Will BTC exceed $100k by June 2026?").
     * @param questionId Unique identifier for the question (can be keccak256 of off-chain data).
     * @param expiry     Unix timestamp when the market closes for trading.
     * @return marketId    The ID of the newly created market.
     * @return conditionId The CTF condition identifier.
     */
    function createMarket(
        string calldata question,
        bytes32 questionId,
        uint256 expiry
    ) external onlyAuthorized returns (uint256 marketId, bytes32 conditionId) {
        require(bytes(question).length > 0, "Factory: empty question");
        require(expiry > block.timestamp, "Factory: expiry in past");

        // This contract is the oracle for CTF — it will call reportPayouts after UMA settles
        address oracle = address(this);

        // Compute conditionId
        conditionId = keccak256(abi.encodePacked(oracle, questionId, uint256(2)));

        // Ensure no duplicate condition
        require(conditionToMarketId[conditionId] == 0, "Factory: condition exists");

        // Prepare CTF condition (binary: 2 outcomes)
        conditionalTokens.prepareCondition(oracle, questionId, 2);

        // Compute token IDs for YES and NO
        bytes32 yesCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 1);
        bytes32 noCollectionId = conditionalTokens.getCollectionId(bytes32(0), conditionId, 2);
        uint256 yesTokenId = conditionalTokens.getPositionId(address(usdc), yesCollectionId);
        uint256 noTokenId = conditionalTokens.getPositionId(address(usdc), noCollectionId);

        // Store market (1-indexed)
        marketId = ++marketCount;
        markets[marketId] = Market({
            conditionId: conditionId,
            questionId: questionId,
            oracle: oracle,
            expiry: expiry,
            resolved: false,
            active: true,
            question: question,
            assertionId: bytes32(0),
            yesTokenId: yesTokenId,
            noTokenId: noTokenId
        });

        conditionToMarketId[conditionId] = marketId;

        emit MarketCreated(
            marketId,
            conditionId,
            questionId,
            question,
            oracle,
            expiry,
            yesTokenId,
            noTokenId
        );
    }

    // ══════════════════════════════════════════════════════════════
    //                     MARKET RESOLUTION
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Request market resolution via UMA's Optimistic Oracle V3.
     * @dev Anyone can call this after the market expiry. An assertion is made on UMA
     *      claiming "YES" wins. If disputed, UMA's DVM resolves it.
     *      Caller must have approved `assertionBond` of USDC to this contract.
     *
     * @param marketId The market to resolve.
     * @param yesWins  Whether the assertion claims YES outcome won.
     */
    function requestResolution(
        uint256 marketId,
        bool yesWins
    ) external nonReentrant {
        Market storage market = markets[marketId];
        require(market.conditionId != bytes32(0), "Factory: market not found");
        require(market.active, "Factory: market inactive");
        require(!market.resolved, "Factory: already resolved");
        require(block.timestamp >= market.expiry, "Factory: not expired");
        require(market.assertionId == bytes32(0), "Factory: resolution pending");

        // Build claim text
        string memory outcome = yesWins ? "YES" : "NO";
        bytes memory claim = abi.encodePacked(
            "OraclBet market #", _uint2str(marketId),
            ": '", market.question, "' resolved as ", outcome
        );

        // Pull bond from caller
        usdc.safeTransferFrom(msg.sender, address(this), assertionBond);

        // Approve UMA OOv3 to pull bond
        usdc.forceApprove(address(umaOracle), assertionBond);

        // Assert on UMA OOv3
        bytes32 assertionId = umaOracle.assertTruth(
            claim,
            msg.sender,           // asserter gets bond back if truthful
            address(this),        // callback recipient
            address(0),           // no escalation manager
            assertionLiveness,
            usdc,
            assertionBond,
            umaOracle.defaultIdentifier(),
            bytes32(0)            // no domain
        );

        market.assertionId = assertionId;
        assertionToMarketId[assertionId] = marketId;

        emit ResolutionRequested(marketId, assertionId, msg.sender);
    }

    /**
     * @notice Finalize market resolution after UMA assertion settles.
     * @dev Settles the UMA assertion and reports payouts to CTF.
     *      Can be called by anyone after the liveness period.
     *
     * @param marketId The market to resolve.
     */
    function resolveMarket(uint256 marketId) external nonReentrant {
        Market storage market = markets[marketId];
        require(market.conditionId != bytes32(0), "Factory: market not found");
        require(!market.resolved, "Factory: already resolved");
        require(market.assertionId != bytes32(0), "Factory: no assertion");

        // Settle assertion on UMA (reverts if liveness not elapsed)
        umaOracle.settleAssertion(market.assertionId);

        // Get settlement result
        IUmaOOv3.Assertion memory assertion = umaOracle.getAssertion(market.assertionId);
        require(assertion.settled, "Factory: not settled");

        bool yesWins = assertion.settlementResolution;

        // Report payouts to CTF
        uint256[] memory payouts = new uint256[](2);
        if (yesWins) {
            payouts[0] = 1; // YES wins
            payouts[1] = 0;
        } else {
            payouts[0] = 0;
            payouts[1] = 1; // NO wins
        }

        conditionalTokens.reportPayouts(market.questionId, payouts);

        market.resolved = true;
        market.active = false;

        emit MarketResolved(marketId, market.conditionId, yesWins);
    }

    /**
     * @notice Emergency resolution by admin (bypasses UMA).
     * @dev Only for cases where UMA resolution is stuck or market needs immediate settlement.
     * @param marketId The market to resolve.
     * @param yesWins  Whether YES outcome wins.
     */
    function emergencyResolve(
        uint256 marketId,
        bool yesWins
    ) external onlyOwner {
        Market storage market = markets[marketId];
        require(market.conditionId != bytes32(0), "Factory: market not found");
        require(!market.resolved, "Factory: already resolved");

        uint256[] memory payouts = new uint256[](2);
        if (yesWins) {
            payouts[0] = 1;
            payouts[1] = 0;
        } else {
            payouts[0] = 0;
            payouts[1] = 1;
        }

        conditionalTokens.reportPayouts(market.questionId, payouts);

        market.resolved = true;
        market.active = false;

        emit MarketResolved(marketId, market.conditionId, yesWins);
    }

    // ══════════════════════════════════════════════════════════════
    //                     VIEW FUNCTIONS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Get full market details.
     * @param marketId The market to query.
     * @return The Market struct.
     */
    function getMarket(uint256 marketId) external view returns (Market memory) {
        require(marketId > 0 && marketId <= marketCount, "Factory: invalid ID");
        return markets[marketId];
    }

    /**
     * @notice Get the YES and NO token IDs for a market.
     * @param marketId The market to query.
     * @return yesTokenId The ERC-1155 token ID for YES.
     * @return noTokenId  The ERC-1155 token ID for NO.
     */
    function getTokenIds(uint256 marketId)
        external
        view
        returns (uint256 yesTokenId, uint256 noTokenId)
    {
        Market storage m = markets[marketId];
        return (m.yesTokenId, m.noTokenId);
    }

    /**
     * @notice Get active market IDs with pagination.
     * @param offset Start index (1-based).
     * @param limit  Maximum results (capped at 200).
     * @return ids Array of active market IDs.
     */
    function getActiveMarkets(
        uint256 offset,
        uint256 limit
    ) external view returns (uint256[] memory ids) {
        if (limit == 0) limit = 50;
        if (limit > 200) limit = 200;
        if (offset == 0) offset = 1;

        uint256 end = offset + limit;
        if (end > marketCount + 1) end = marketCount + 1;

        // Count active
        uint256 count;
        for (uint256 i = offset; i < end; i++) {
            if (markets[i].active) count++;
        }

        ids = new uint256[](count);
        uint256 idx;
        for (uint256 i = offset; i < end; i++) {
            if (markets[i].active) {
                ids[idx++] = i;
            }
        }
    }

    // ══════════════════════════════════════════════════════════════
    //                      ADMIN FUNCTIONS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Deactivate a market (stops trading, does not resolve).
     * @param marketId The market to deactivate.
     */
    function deactivateMarket(uint256 marketId) external onlyOwner {
        require(marketId > 0 && marketId <= marketCount, "Factory: invalid ID");
        require(markets[marketId].active, "Factory: already inactive");
        markets[marketId].active = false;
        emit MarketDeactivated(marketId);
    }

    /**
     * @notice Set the UMA assertion liveness period.
     * @param newLiveness New liveness in seconds (min 300 = 5 min, max 86400 = 24h).
     */
    function setAssertionLiveness(uint64 newLiveness) external onlyOwner {
        require(newLiveness >= 300, "Factory: liveness too short");
        require(newLiveness <= 86400, "Factory: liveness too long");
        uint64 old = assertionLiveness;
        assertionLiveness = newLiveness;
        emit AssertionLivenessUpdated(old, newLiveness);
    }

    /**
     * @notice Set the UMA assertion bond amount.
     * @param newBond New bond in USDC (min 1 USDC = 1e6).
     */
    function setAssertionBond(uint256 newBond) external onlyOwner {
        require(newBond >= 1e6, "Factory: bond too low");
        uint256 old = assertionBond;
        assertionBond = newBond;
        emit AssertionBondUpdated(old, newBond);
    }

    /**
     * @notice Authorize or revoke a market creator.
     * @param creator    Address to authorize/revoke.
     * @param authorized Whether the address is authorized.
     */
    function setAuthorizedCreator(address creator, bool authorized) external onlyOwner {
        require(creator != address(0), "Factory: zero address");
        authorizedCreators[creator] = authorized;
        emit CreatorAuthorizationUpdated(creator, authorized);
    }

    // ══════════════════════════════════════════════════════════════
    //                     INTERNAL HELPERS
    // ══════════════════════════════════════════════════════════════

    /**
     * @notice Convert uint to string (for UMA claim text).
     */
    function _uint2str(uint256 value) internal pure returns (string memory) {
        if (value == 0) return "0";
        uint256 temp = value;
        uint256 digits;
        while (temp != 0) {
            digits++;
            temp /= 10;
        }
        bytes memory buffer = new bytes(digits);
        while (value != 0) {
            digits--;
            buffer[digits] = bytes1(uint8(48 + (value % 10)));
            value /= 10;
        }
        return string(buffer);
    }
}
