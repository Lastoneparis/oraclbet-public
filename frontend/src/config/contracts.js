/**
 * On-chain contract configuration for OraclBet (Polygon)
 *
 * Users interact directly with these contracts via their wallet.
 * The backend is an indexer/read layer only.
 */

export const POLYGON_CHAIN_ID = 137;

// ─── Contract Addresses (Polygon Mainnet) ───────────────────────────
export const CONTRACTS = {
  CONDITIONAL_TOKENS: '0x049f69181C590b4C2dB895cde6EE18fcf1f4AF9f',
  MARKET_MAKER:       '0xee9530cDcd0403Ef6292aaF49c55f97370f5E2e9',
  MARKET_FACTORY:     '0x7A484FE415DB91B3057e57cd7Fa27224847A2aFd',
  USDC:               '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  UMA_ADAPTER:        '0xB345e23bD1f22d3369b54c4E964C2DB0fD74542E',
  FEE_COLLECTOR:      '0x914e91340EDbb2D218fF93021D08B64FF8582116', // Platform treasury
};

// ─── ABIs (minimal — only functions called from frontend) ────────────

export const ERC20_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'spender', type: 'address' },
      { name: 'amount', type: 'uint256' },
    ],
    outputs: [{ type: 'bool' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'spender', type: 'address' },
    ],
    outputs: [{ type: 'uint256' }],
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'account', type: 'address' }],
    outputs: [{ type: 'uint256' }],
  },
];

export const MARKET_MAKER_ABI = [
  {
    name: 'buy',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'conditionId', type: 'bytes32' },
      { name: 'outcomeIndex', type: 'uint256' },
      { name: 'maxCost', type: 'uint256' },
    ],
    outputs: [{ name: 'sharesBought', type: 'uint256' }],
  },
  {
    name: 'sell',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'conditionId', type: 'bytes32' },
      { name: 'outcomeIndex', type: 'uint256' },
      { name: 'sharesToSell', type: 'uint256' },
      { name: 'minProceeds', type: 'uint256' },
    ],
    outputs: [{ name: 'proceeds', type: 'uint256' }],
  },
  {
    name: 'getPrice',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'conditionId', type: 'bytes32' }],
    outputs: [
      { name: 'yesPrice', type: 'uint256' },
      { name: 'noPrice', type: 'uint256' },
    ],
  },
  {
    name: 'calcBuyCost',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'conditionId', type: 'bytes32' },
      { name: 'outcomeIndex', type: 'uint256' },
      { name: 'shares', type: 'uint256' },
    ],
    outputs: [{ name: 'cost', type: 'uint256' }],
  },
  {
    name: 'calcSellProceeds',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'conditionId', type: 'bytes32' },
      { name: 'outcomeIndex', type: 'uint256' },
      { name: 'shares', type: 'uint256' },
    ],
    outputs: [{ name: 'proceeds', type: 'uint256' }],
  },
  {
    name: 'collateralToken',
    type: 'function',
    stateMutability: 'view',
    inputs: [],
    outputs: [{ type: 'address' }],
  },
  // Events for indexing
  {
    name: 'Buy',
    type: 'event',
    inputs: [
      { name: 'conditionId', type: 'bytes32', indexed: true },
      { name: 'buyer', type: 'address', indexed: true },
      { name: 'outcomeIndex', type: 'uint256', indexed: false },
      { name: 'shares', type: 'uint256', indexed: false },
      { name: 'cost', type: 'uint256', indexed: false },
    ],
  },
  {
    name: 'Sell',
    type: 'event',
    inputs: [
      { name: 'conditionId', type: 'bytes32', indexed: true },
      { name: 'seller', type: 'address', indexed: true },
      { name: 'outcomeIndex', type: 'uint256', indexed: false },
      { name: 'shares', type: 'uint256', indexed: false },
      { name: 'proceeds', type: 'uint256', indexed: false },
    ],
  },
];

export const CONDITIONAL_TOKENS_ABI = [
  {
    name: 'redeemPositions',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'collateralToken', type: 'address' },
      { name: 'parentCollectionId', type: 'bytes32' },
      { name: 'conditionId', type: 'bytes32' },
      { name: 'indexSets', type: 'uint256[]' },
    ],
    outputs: [],
  },
  {
    name: 'setApprovalForAll',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [
      { name: 'operator', type: 'address' },
      { name: 'approved', type: 'bool' },
    ],
    outputs: [],
  },
  {
    name: 'isApprovedForAll',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'operator', type: 'address' },
    ],
    outputs: [{ type: 'bool' }],
  },
  {
    name: 'balanceOf',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'owner', type: 'address' },
      { name: 'id', type: 'uint256' },
    ],
    outputs: [{ type: 'uint256' }],
  },
  // Events
  {
    name: 'PayoutRedemption',
    type: 'event',
    inputs: [
      { name: 'redeemer', type: 'address', indexed: true },
      { name: 'collateralToken', type: 'address', indexed: true },
      { name: 'conditionId', type: 'bytes32', indexed: true },
      { name: 'grossPayout', type: 'uint256', indexed: false },
      { name: 'fee', type: 'uint256', indexed: false },
      { name: 'netPayout', type: 'uint256', indexed: false },
    ],
  },
];

// USDC has 6 decimals
export const USDC_DECIMALS = 6;
// CTF tokens use USDC decimals (6) — minted 1:1 with USDC collateral via splitPosition
export const SHARE_DECIMALS = 6;
