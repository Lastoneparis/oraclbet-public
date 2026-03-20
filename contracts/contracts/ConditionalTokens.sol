// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title ConditionalTokens — Gnosis CTF-style conditional token framework
/// @notice ERC-1155 tokens representing positions in binary prediction markets.
///         Each market (condition) is identified by (oracle, questionId, outcomeSlotCount).
///         For binary markets the two outcome index sets are 1 (YES) and 2 (NO).
///         Includes integrated fee collection on winning redemptions.
contract ConditionalTokens is ERC1155, ReentrancyGuard, Pausable, Ownable {
    using SafeERC20 for IERC20;

    // ──────────────────────────── Events ────────────────────────────

    event ConditionPreparation(
        bytes32 indexed conditionId,
        address indexed oracle,
        bytes32 indexed questionId,
        uint256 outcomeSlotCount
    );

    event PositionSplit(
        address indexed stakeholder,
        IERC20 indexed collateralToken,
        bytes32 indexed conditionId,
        uint256 amount
    );

    event PositionsMerge(
        address indexed stakeholder,
        IERC20 indexed collateralToken,
        bytes32 indexed conditionId,
        uint256 amount
    );

    event PayoutRedemption(
        address indexed redeemer,
        IERC20 indexed collateralToken,
        bytes32 indexed conditionId,
        uint256 grossPayout,
        uint256 fee,
        uint256 netPayout
    );

    event ConditionResolution(
        bytes32 indexed conditionId,
        address indexed oracle,
        bytes32 indexed questionId,
        uint256[] payoutNumerators
    );

    event FeeRateUpdated(uint256 oldRate, uint256 newRate);
    event FeeWithdrawn(address indexed token, address indexed to, uint256 amount);
    event FeeRecipientUpdated(address indexed oldRecipient, address indexed newRecipient);

    // ──────────────────────────── Storage ────────────────────────────

    /// @notice payoutNumerators[conditionId][outcomeIndex] — payout weight per outcome
    mapping(bytes32 => uint256[]) public payoutNumerators;

    /// @notice payoutDenominator[conditionId] — sum of all payout numerators (0 = unresolved)
    mapping(bytes32 => uint256) public payoutDenominator;

    /// @notice conditionOracles[conditionId] — the oracle authorised to resolve this condition
    mapping(bytes32 => address) public conditionOracles;

    /// @notice outcomeSlotCounts[conditionId] — number of outcomes for this condition
    mapping(bytes32 => uint256) public outcomeSlotCounts;

    /// @notice Fee rate in basis points (200 = 2%, max 500 = 5%)
    uint256 public feeRate;
    uint256 public constant MAX_FEE = 500; // 5% max

    /// @notice Accumulated fees per collateral token
    mapping(address => uint256) public collectedFees;

    /// @notice Address that receives withdrawn fees
    address public feeRecipient;

    /// @notice Addresses allowed to prepare conditions (MarketFactory)
    mapping(address => bool) public authorizedPreparer;

    // ──────────────────────────── Constructor ────────────────────────────

    /// @param _feeRate Initial fee rate in basis points (200 = 2%)
    /// @param _feeRecipient Address to receive withdrawn fees (treasury/multisig)
    constructor(
        uint256 _feeRate,
        address _feeRecipient
    ) ERC1155("") Ownable(msg.sender) {
        require(_feeRate <= MAX_FEE, "CT: fee too high");
        require(_feeRecipient != address(0), "CT: zero fee recipient");
        feeRate = _feeRate;
        feeRecipient = _feeRecipient;
        // Owner is always authorized to prepare conditions
        authorizedPreparer[msg.sender] = true;
    }

    // ──────────────────────────── Views ────────────────────────────

    /// @notice Derive the conditionId from the oracle, questionId, and outcomeSlotCount.
    function getConditionId(
        address oracle,
        bytes32 questionId,
        uint256 outcomeSlotCount
    ) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(oracle, questionId, outcomeSlotCount));
    }

    /// @notice Derive a collectionId from parentCollectionId, conditionId, and indexSet.
    function getCollectionId(
        bytes32 parentCollectionId,
        bytes32 conditionId,
        uint256 indexSet
    ) public pure returns (bytes32) {
        return keccak256(abi.encodePacked(parentCollectionId, conditionId, indexSet));
    }

    /// @notice Derive a positionId (ERC-1155 token ID) from collateralToken and collectionId.
    function getPositionId(
        IERC20 collateralToken,
        bytes32 collectionId
    ) public pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(collateralToken, collectionId)));
    }

    /// @notice Get the full payout numerator array for a condition.
    function getPayoutNumerators(bytes32 conditionId) external view returns (uint256[] memory) {
        return payoutNumerators[conditionId];
    }

    // ──────────────────────────── Condition lifecycle ────────────────────────────

    /// @notice Prepare (create) a new condition. Idempotent — skips if already prepared.
    /// @dev Only authorized preparers (owner, MarketFactory) can call this.
    ///      Made idempotent to prevent front-running griefing attacks.
    /// @param oracle       Address authorised to resolve this condition.
    /// @param questionId   Arbitrary identifier linking to an off-chain question.
    /// @param outcomeSlotCount Number of outcomes (2 for binary markets).
    function prepareCondition(
        address oracle,
        bytes32 questionId,
        uint256 outcomeSlotCount
    ) external {
        require(authorizedPreparer[msg.sender], "CT: not authorized");
        require(oracle != address(0), "CT: zero oracle");
        require(outcomeSlotCount >= 2, "CT: need >=2 outcomes");
        require(outcomeSlotCount <= 256, "CT: too many outcomes");

        bytes32 conditionId = getConditionId(oracle, questionId, outcomeSlotCount);

        // Idempotent: skip if already prepared (prevents front-running griefing)
        if (outcomeSlotCounts[conditionId] != 0) {
            return;
        }

        outcomeSlotCounts[conditionId] = outcomeSlotCount;
        conditionOracles[conditionId] = oracle;

        emit ConditionPreparation(conditionId, oracle, questionId, outcomeSlotCount);
    }

    // ──────────────────────────── Split / Merge ────────────────────────────

    /// @notice Split `amount` of collateral into conditional tokens according to `partition`.
    function splitPosition(
        IERC20 collateralToken,
        bytes32 parentCollectionId,
        bytes32 conditionId,
        uint256[] calldata partition,
        uint256 amount
    ) external nonReentrant whenNotPaused {
        require(amount > 0, "CT: amount is zero");
        uint256 slotCount = outcomeSlotCounts[conditionId];
        require(slotCount > 0, "CT: condition not prepared");

        // Validate partition covers all outcome slots exactly once
        uint256 fullMask = (1 << slotCount) - 1;
        uint256 combined;
        for (uint256 i = 0; i < partition.length; i++) {
            uint256 indexSet = partition[i];
            require(indexSet > 0 && indexSet <= fullMask, "CT: invalid index set");
            require(combined & indexSet == 0, "CT: overlapping partition");
            combined |= indexSet;
        }
        require(combined == fullMask, "CT: partition incomplete");

        // Transfer collateral in
        if (parentCollectionId == bytes32(0)) {
            collateralToken.safeTransferFrom(msg.sender, address(this), amount);
        } else {
            uint256 parentPositionId = getPositionId(collateralToken, parentCollectionId);
            _burn(msg.sender, parentPositionId, amount);
        }

        // Mint conditional tokens for each partition element
        for (uint256 i = 0; i < partition.length; i++) {
            bytes32 collectionId = getCollectionId(parentCollectionId, conditionId, partition[i]);
            uint256 positionId = getPositionId(collateralToken, collectionId);
            _mint(msg.sender, positionId, amount, "");
        }

        emit PositionSplit(msg.sender, collateralToken, conditionId, amount);
    }

    /// @notice Merge conditional tokens back into collateral.
    function mergePositions(
        IERC20 collateralToken,
        bytes32 parentCollectionId,
        bytes32 conditionId,
        uint256[] calldata partition,
        uint256 amount
    ) external nonReentrant whenNotPaused {
        require(amount > 0, "CT: amount is zero");
        uint256 slotCount = outcomeSlotCounts[conditionId];
        require(slotCount > 0, "CT: condition not prepared");

        uint256 fullMask = (1 << slotCount) - 1;
        uint256 combined;
        for (uint256 i = 0; i < partition.length; i++) {
            uint256 indexSet = partition[i];
            require(indexSet > 0 && indexSet <= fullMask, "CT: invalid index set");
            require(combined & indexSet == 0, "CT: overlapping partition");
            combined |= indexSet;
        }
        require(combined == fullMask, "CT: partition incomplete");

        // Burn conditional tokens
        for (uint256 i = 0; i < partition.length; i++) {
            bytes32 collectionId = getCollectionId(parentCollectionId, conditionId, partition[i]);
            uint256 positionId = getPositionId(collateralToken, collectionId);
            _burn(msg.sender, positionId, amount);
        }

        // Return collateral
        if (parentCollectionId == bytes32(0)) {
            collateralToken.safeTransfer(msg.sender, amount);
        } else {
            uint256 parentPositionId = getPositionId(collateralToken, parentCollectionId);
            _mint(msg.sender, parentPositionId, amount, "");
        }

        emit PositionsMerge(msg.sender, collateralToken, conditionId, amount);
    }

    // ──────────────────────────── Resolution ────────────────────────────

    /// @notice Oracle reports the payout vector for a condition.
    function reportPayouts(bytes32 questionId, uint256[] calldata payouts) external nonReentrant {
        bytes32 conditionId = getConditionId(msg.sender, questionId, payouts.length);

        require(outcomeSlotCounts[conditionId] > 0, "CT: condition not prepared");
        require(payoutDenominator[conditionId] == 0, "CT: already resolved");
        require(conditionOracles[conditionId] == msg.sender, "CT: not the oracle");
        require(payouts.length == outcomeSlotCounts[conditionId], "CT: payout length mismatch");

        uint256 denominator;
        for (uint256 i = 0; i < payouts.length; i++) {
            denominator += payouts[i];
        }
        require(denominator > 0, "CT: payout is zero");

        payoutDenominator[conditionId] = denominator;
        payoutNumerators[conditionId] = payouts;

        emit ConditionResolution(conditionId, msg.sender, questionId, payouts);
    }

    // ──────────────────────────── Redemption (with integrated fees) ────────────────────────────

    /// @notice Redeem resolved positions for collateral. Fee is deducted automatically.
    /// @dev Redemption is NEVER paused — users must always be able to withdraw.
    function redeemPositions(
        IERC20 collateralToken,
        bytes32 parentCollectionId,
        bytes32 conditionId,
        uint256[] calldata indexSets
    ) external nonReentrant {
        uint256 denominator = payoutDenominator[conditionId];
        require(denominator > 0, "CT: not resolved yet");

        uint256 totalPayout;

        for (uint256 i = 0; i < indexSets.length; i++) {
            uint256 indexSet = indexSets[i];
            require(indexSet > 0, "CT: invalid index set");

            bytes32 collectionId = getCollectionId(parentCollectionId, conditionId, indexSet);
            uint256 positionId = getPositionId(collateralToken, collectionId);
            uint256 tokenBalance = balanceOf(msg.sender, positionId);

            if (tokenBalance == 0) continue;

            // Calculate payout numerator for this index set
            uint256 numerator;
            uint256[] storage nums = payoutNumerators[conditionId];
            uint256 slotCount = outcomeSlotCounts[conditionId];

            for (uint256 j = 0; j < slotCount; j++) {
                if (indexSet & (1 << j) != 0) {
                    numerator += nums[j];
                }
            }

            uint256 payout = (tokenBalance * numerator) / denominator;
            if (payout > 0) {
                totalPayout += payout;
            }

            // Burn all tokens for this position regardless of payout
            _burn(msg.sender, positionId, tokenBalance);
        }

        if (totalPayout > 0) {
            // Calculate and deduct fee
            uint256 fee = (totalPayout * feeRate) / 10000;
            uint256 netPayout = totalPayout - fee;

            if (fee > 0) {
                collectedFees[address(collateralToken)] += fee;
            }

            if (parentCollectionId == bytes32(0)) {
                collateralToken.safeTransfer(msg.sender, netPayout);
            } else {
                uint256 parentPositionId = getPositionId(collateralToken, parentCollectionId);
                _mint(msg.sender, parentPositionId, netPayout, "");
            }

            emit PayoutRedemption(msg.sender, collateralToken, conditionId, totalPayout, fee, netPayout);
        }
    }

    // ──────────────────────────── Fee Management ────────────────────────────

    /// @notice Withdraw accumulated fees for a token
    function withdrawFees(address token) external onlyOwner {
        uint256 amount = collectedFees[token];
        require(amount > 0, "CT: no fees");
        collectedFees[token] = 0;
        IERC20(token).safeTransfer(feeRecipient, amount);
        emit FeeWithdrawn(token, feeRecipient, amount);
    }

    /// @notice Update the fee rate (basis points, max 5%)
    function setFeeRate(uint256 newRate) external onlyOwner {
        require(newRate <= MAX_FEE, "CT: fee too high");
        uint256 oldRate = feeRate;
        feeRate = newRate;
        emit FeeRateUpdated(oldRate, newRate);
    }

    /// @notice Update the fee recipient address
    function setFeeRecipient(address newRecipient) external onlyOwner {
        require(newRecipient != address(0), "CT: zero address");
        address old = feeRecipient;
        feeRecipient = newRecipient;
        emit FeeRecipientUpdated(old, newRecipient);
    }

    // ──────────────────────────── Admin ────────────────────────────

    /// @notice Authorize or revoke an address for condition preparation (e.g., MarketFactory)
    function setAuthorizedPreparer(address preparer, bool authorized) external onlyOwner {
        authorizedPreparer[preparer] = authorized;
    }

    /// @notice Pause split and merge operations (redemption is NEVER paused)
    function pause() external onlyOwner {
        _pause();
    }

    /// @notice Unpause
    function unpause() external onlyOwner {
        _unpause();
    }
}
