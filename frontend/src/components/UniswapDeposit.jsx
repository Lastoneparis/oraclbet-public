import { useState, useEffect, useCallback } from 'react';
import { useAccount, useReadContract, useWriteContract, useWaitForTransactionReceipt } from 'wagmi';
import { parseUnits, formatUnits, encodeFunctionData, maxUint256 } from 'viem';
import { Loader2, ArrowDown, Settings, ChevronDown, ExternalLink, AlertTriangle, CheckCircle, RefreshCw } from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';

// ── Polygon Contract Addresses ──────────────────────────────
const SWAP_ROUTER = '0x68b3465833fb72A70ecDF485E0e4C7bD8665Fc45';
const QUOTER_V2 = '0x61fFE014bA17989E743c5F6cB21bF9697530B21e';
const WMATIC = '0x0d500B1d8E8eF31E21C99d1Db9A6444d3ADf1270';
const USDC = '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359';
const PLATFORM_TREASURY = '0x914e91340EDbb2D218fF93021D08B64FF8582116';

// ── Supported Tokens ────────────────────────────────────────
const TOKENS = [
  { symbol: 'MATIC', name: 'Polygon', address: WMATIC, decimals: 18, isNative: true, color: '#8247e5', logo: 'https://assets.coingecko.com/coins/images/4713/small/matic-token-icon.png' },
  { symbol: 'WMATIC', name: 'Wrapped MATIC', address: WMATIC, decimals: 18, isNative: false, color: '#8247e5', logo: 'https://assets.coingecko.com/coins/images/4713/small/matic-token-icon.png' },
  { symbol: 'WETH', name: 'Wrapped Ether', address: '0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619', decimals: 18, isNative: false, color: '#627EEA', logo: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png' },
  { symbol: 'USDT', name: 'Tether USD', address: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F', decimals: 6, isNative: false, color: '#26A17B', logo: 'https://assets.coingecko.com/coins/images/325/small/Tether.png' },
  { symbol: 'DAI', name: 'Dai Stablecoin', address: '0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063', decimals: 18, isNative: false, color: '#F5AC37', logo: 'https://assets.coingecko.com/coins/images/9956/small/Badge_Dai.png' },
  { symbol: 'LINK', name: 'Chainlink', address: '0x53E0bca35eC356BD5ddDFebbD1Fc0fD03FaBad39', decimals: 18, isNative: false, color: '#2A5ADA', logo: 'https://assets.coingecko.com/coins/images/877/small/chainlink-new-logo.png' },
  { symbol: 'UNI', name: 'Uniswap', address: '0xb33EaAd8d922B1083446DC23f610c2567fB5180f', decimals: 18, isNative: false, color: '#FF007A', logo: 'https://assets.coingecko.com/coins/images/12504/small/uni.jpg' },
  { symbol: 'WBTC', name: 'Wrapped BTC', address: '0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6', decimals: 8, isNative: false, color: '#F7931A', logo: 'https://assets.coingecko.com/coins/images/7598/small/wrapped_bitcoin_wbtc.png' },
  { symbol: 'AAVE', name: 'Aave', address: '0xD6DF932A45C0f255f85145f286eA0b292B21C90B', decimals: 18, isNative: false, color: '#B6509E', logo: 'https://assets.coingecko.com/coins/images/12645/small/AAVE.png' },
];

// ── Slippage Options ────────────────────────────────────────
const SLIPPAGE_OPTIONS = [0.1, 0.5, 1.0];

// ── Minimal ABIs ────────────────────────────────────────────
const ERC20_ABI = [
  { name: 'approve', type: 'function', stateMutability: 'nonpayable', inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }], outputs: [{ type: 'bool' }] },
  { name: 'allowance', type: 'function', stateMutability: 'view', inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }], outputs: [{ type: 'uint256' }] },
  { name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ name: 'account', type: 'address' }], outputs: [{ type: 'uint256' }] },
];

const QUOTER_V2_ABI = [
  {
    name: 'quoteExactInputSingle',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{
      name: 'params',
      type: 'tuple',
      components: [
        { name: 'tokenIn', type: 'address' },
        { name: 'tokenOut', type: 'address' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'fee', type: 'uint24' },
        { name: 'sqrtPriceLimitX96', type: 'uint160' },
      ],
    }],
    outputs: [
      { name: 'amountOut', type: 'uint256' },
      { name: 'sqrtPriceX96After', type: 'uint160' },
      { name: 'initializedTicksCrossed', type: 'uint32' },
      { name: 'gasEstimate', type: 'uint256' },
    ],
  },
];

const SWAP_ROUTER_ABI = [
  {
    name: 'exactInputSingle',
    type: 'function',
    stateMutability: 'payable',
    inputs: [{
      name: 'params',
      type: 'tuple',
      components: [
        { name: 'tokenIn', type: 'address' },
        { name: 'tokenOut', type: 'address' },
        { name: 'fee', type: 'uint24' },
        { name: 'recipient', type: 'address' },
        { name: 'amountIn', type: 'uint256' },
        { name: 'amountOutMinimum', type: 'uint256' },
        { name: 'sqrtPriceLimitX96', type: 'uint160' },
      ],
    }],
    outputs: [{ name: 'amountOut', type: 'uint256' }],
  },
  {
    name: 'multicall',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      { name: 'deadline', type: 'uint256' },
      { name: 'data', type: 'bytes[]' },
    ],
    outputs: [{ name: 'results', type: 'bytes[]' }],
  },
];

const WETH_ABI = [
  { name: 'deposit', type: 'function', stateMutability: 'payable', inputs: [], outputs: [] },
];

// ── Pool Fee Tiers ──────────────────────────────────────────
const FEE_TIERS = [500, 3000, 10000]; // 0.05%, 0.3%, 1%

// ── Styles ──────────────────────────────────────────────────
const CARD = { backgroundColor: '#171923', border: '1px solid #1e2130', borderRadius: '12px' };
const INPUT_STYLE = {
  width: '100%', backgroundColor: '#0f1116', border: '1px solid #1e2130',
  borderRadius: '8px', color: '#fff', fontSize: '20px', fontWeight: 700,
  padding: '16px', outline: 'none',
};

export default function UniswapDeposit({ onDepositComplete }) {
  const { address, chainId } = useAccount();
  const { refreshUser } = useAuth();
  const { writeContractAsync } = useWriteContract();

  const [selectedToken, setSelectedToken] = useState(TOKENS[0]); // MATIC default
  const [inputAmount, setInputAmount] = useState('');
  const [quoteAmount, setQuoteAmount] = useState(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quoteError, setQuoteError] = useState(null);
  const [bestFee, setBestFee] = useState(3000);
  const [slippage, setSlippage] = useState(0.5);
  const [showSlippage, setShowSlippage] = useState(false);
  const [showTokenSelect, setShowTokenSelect] = useState(false);
  const [step, setStep] = useState('idle'); // idle, approving, swapping, verifying, done, error
  const [txHash, setTxHash] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [priceImpact, setPriceImpact] = useState(null);
  const [gasEstimate, setGasEstimate] = useState(null);

  // Read token balance
  const { data: tokenBalance, refetch: refetchBalance } = useReadContract({
    address: selectedToken.address,
    abi: ERC20_ABI,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    query: { enabled: !!address && !selectedToken.isNative },
  });

  // Read allowance
  const { data: currentAllowance, refetch: refetchAllowance } = useReadContract({
    address: selectedToken.address,
    abi: ERC20_ABI,
    functionName: 'allowance',
    args: address ? [address, SWAP_ROUTER] : undefined,
    query: { enabled: !!address && !selectedToken.isNative },
  });

  const formattedBalance = tokenBalance
    ? parseFloat(formatUnits(tokenBalance, selectedToken.decimals))
    : 0;

  // ── Get Quote ──────────────────────────────────────────
  const fetchQuote = useCallback(async () => {
    if (!inputAmount || parseFloat(inputAmount) <= 0) {
      setQuoteAmount(null);
      setPriceImpact(null);
      return;
    }

    setQuoteLoading(true);
    setQuoteError(null);

    try {
      const amountIn = parseUnits(inputAmount, selectedToken.decimals);
      const tokenIn = selectedToken.address;

      // Try all fee tiers, pick the best quote
      let bestQuote = null;
      let bestFeeTier = 3000;

      for (const fee of FEE_TIERS) {
        try {
          // Use eth_call to simulate the quoter (it reverts with the result)
          const callData = encodeFunctionData({
            abi: QUOTER_V2_ABI,
            functionName: 'quoteExactInputSingle',
            args: [{
              tokenIn,
              tokenOut: USDC,
              amountIn,
              fee,
              sqrtPriceLimitX96: 0n,
            }],
          });

          const response = await fetch('https://polygon-bor-rpc.publicnode.com', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              jsonrpc: '2.0',
              id: 1,
              method: 'eth_call',
              params: [{ to: QUOTER_V2, data: callData }, 'latest'],
            }),
          });

          const result = await response.json();
          if (result.result && result.result !== '0x') {
            // Decode: first 32 bytes = amountOut
            const hex = result.result.slice(2);
            const amountOut = BigInt('0x' + hex.slice(0, 64));
            const gasEst = BigInt('0x' + hex.slice(192, 256));

            if (!bestQuote || amountOut > bestQuote) {
              bestQuote = amountOut;
              bestFeeTier = fee;
              setGasEstimate(gasEst);
            }
          }
        } catch {
          // This fee tier doesn't have a pool, skip
        }
      }

      if (bestQuote) {
        const usdcOut = parseFloat(formatUnits(bestQuote, 6));
        setQuoteAmount(usdcOut);
        setBestFee(bestFeeTier);

        // Calculate rough price impact (compare to 1:1 for stables, or just show fee tier)
        const inputUsd = parseFloat(inputAmount);
        if (selectedToken.symbol === 'USDT' || selectedToken.symbol === 'DAI') {
          const impact = ((inputUsd - usdcOut) / inputUsd) * 100;
          setPriceImpact(impact);
        } else {
          // For non-stables, price impact is relative to the quote
          setPriceImpact(bestFeeTier / 10000); // Just show pool fee as rough estimate
        }
      } else {
        setQuoteError('No liquidity found for this pair. Try a different token or amount.');
        setQuoteAmount(null);
      }
    } catch (err) {
      console.error('Quote error:', err);
      setQuoteError('Failed to get price quote. Please try again.');
      setQuoteAmount(null);
    } finally {
      setQuoteLoading(false);
    }
  }, [inputAmount, selectedToken]);

  // Debounced quote fetch
  useEffect(() => {
    const timer = setTimeout(fetchQuote, 500);
    return () => clearTimeout(timer);
  }, [fetchQuote]);

  // ── Execute Swap ───────────────────────────────────────
  const handleSwap = async () => {
    if (!address || !inputAmount || !quoteAmount) return;

    const amountIn = parseUnits(inputAmount, selectedToken.decimals);
    const minOut = parseUnits(
      (quoteAmount * (1 - slippage / 100)).toFixed(6),
      6
    );
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1800); // 30 min

    try {
      setErrorMsg('');

      // Step 1: Approve (if ERC-20 and insufficient allowance)
      if (!selectedToken.isNative) {
        const needsApproval = !currentAllowance || currentAllowance < amountIn;
        if (needsApproval) {
          setStep('approving');
          await writeContractAsync({
            address: selectedToken.address,
            abi: ERC20_ABI,
            functionName: 'approve',
            args: [SWAP_ROUTER, maxUint256],
            chainId: 137,
          });
          // Wait for approval to propagate
          await new Promise(r => setTimeout(r, 3000));
          await refetchAllowance();
        }
      }

      // Step 2: Execute swap
      setStep('swapping');

      const swapParams = {
        tokenIn: selectedToken.address,
        tokenOut: USDC,
        fee: bestFee,
        recipient: PLATFORM_TREASURY,
        amountIn,
        amountOutMinimum: minOut,
        sqrtPriceLimitX96: 0n,
      };

      let hash;
      if (selectedToken.isNative) {
        // For native MATIC: wrap + swap via multicall
        // Encode the swap call
        const swapCalldata = encodeFunctionData({
          abi: SWAP_ROUTER_ABI,
          functionName: 'exactInputSingle',
          args: [swapParams],
        });

        hash = await writeContractAsync({
          address: SWAP_ROUTER,
          abi: SWAP_ROUTER_ABI,
          functionName: 'multicall',
          args: [deadline, [swapCalldata]],
          value: amountIn,
          chainId: 137,
        });
      } else {
        // For ERC-20 tokens
        // Use multicall with deadline
        const swapCalldata = encodeFunctionData({
          abi: SWAP_ROUTER_ABI,
          functionName: 'exactInputSingle',
          args: [swapParams],
        });

        hash = await writeContractAsync({
          address: SWAP_ROUTER,
          abi: SWAP_ROUTER_ABI,
          functionName: 'multicall',
          args: [deadline, [swapCalldata]],
          chainId: 137,
        });
      }

      setTxHash(hash);
      setStep('verifying');

      // Step 3: Wait for confirmation, then verify with backend
      await new Promise(r => setTimeout(r, 8000));

      const res = await api.post('/wallet/deposit-swap', {
        tx_hash: hash,
        input_token: selectedToken.symbol,
        input_amount: inputAmount,
      });

      setStep('done');
      setInputAmount('');
      setQuoteAmount(null);
      refetchBalance?.();
      refreshUser?.();
      onDepositComplete?.(res.data);

    } catch (err) {
      console.error('Swap error:', err);
      const msg = err?.shortMessage || err?.message || 'Swap failed';
      if (msg.includes('rejected') || msg.includes('denied')) {
        setErrorMsg('Transaction rejected in wallet.');
      } else if (msg.includes('insufficient')) {
        setErrorMsg('Insufficient balance for this swap.');
      } else {
        setErrorMsg(msg.length > 120 ? msg.slice(0, 120) + '...' : msg);
      }
      setStep('error');
    }
  };

  const resetState = () => {
    setStep('idle');
    setTxHash(null);
    setErrorMsg('');
  };

  // ── Render ─────────────────────────────────────────────
  return (
    <div style={{ position: 'relative' }}>
      {/* Header */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: '16px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <svg width="20" height="20" viewBox="0 0 48 48" fill="none">
            <path d="M24 4C12.95 4 4 12.95 4 24s8.95 20 20 20 20-8.95 20-20S35.05 4 24 4z" fill="#FF007A"/>
            <path d="M17.5 19.5c0-3 2.5-5.5 5.5-5.5 2.1 0 3.9 1.2 4.8 2.9.3.6.9.9 1.5.9.3 0 .6-.1.8-.2 1.1-.6 2.4.4 2.2 1.6-.2 1-.8 1.9-1.6 2.5l-1.2.9c-.5.4-.8 1-.8 1.6v1.3c0 .8-.7 1.5-1.5 1.5s-1.5-.7-1.5-1.5v-1.3c0-1.4.6-2.7 1.7-3.5l1.2-.9c.3-.2.5-.5.5-.8 0-.1 0-.2-.1-.3-.5-.9-1.5-1.5-2.6-1.5-1.7 0-3 1.3-3 3 0 .8-.7 1.5-1.5 1.5s-1.4-.7-1.4-1.2zm5.5 13c-.8 0-1.5-.7-1.5-1.5s.7-1.5 1.5-1.5 1.5.7 1.5 1.5-.7 1.5-1.5 1.5z" fill="#fff"/>
          </svg>
          <span style={{ fontSize: '14px', fontWeight: 700, color: '#fff' }}>Swap Any Token to USDC</span>
        </div>
        <button
          onClick={() => setShowSlippage(!showSlippage)}
          style={{
            display: 'flex', alignItems: 'center', gap: '4px',
            background: 'none', border: '1px solid #1e2130', borderRadius: '8px',
            padding: '6px 10px', color: '#94a3b8', cursor: 'pointer', fontSize: '12px',
          }}
        >
          <Settings style={{ width: '14px', height: '14px' }} />
          {slippage}%
        </button>
      </div>

      {/* Slippage Settings */}
      {showSlippage && (
        <div style={{
          ...CARD, padding: '12px', marginBottom: '12px',
          display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          <span style={{ fontSize: '12px', color: '#94a3b8', whiteSpace: 'nowrap' }}>Max Slippage:</span>
          {SLIPPAGE_OPTIONS.map(s => (
            <button
              key={s}
              onClick={() => { setSlippage(s); setShowSlippage(false); }}
              style={{
                padding: '4px 12px', borderRadius: '6px', fontSize: '12px', fontWeight: 600,
                cursor: 'pointer', transition: 'all 0.15s',
                backgroundColor: slippage === s ? 'rgba(255,0,122,0.15)' : '#0f1116',
                border: slippage === s ? '1px solid #FF007A' : '1px solid #1e2130',
                color: slippage === s ? '#FF007A' : '#94a3b8',
              }}
            >
              {s}%
            </button>
          ))}
        </div>
      )}

      {/* Input: Token you're swapping */}
      <div style={{
        ...CARD, padding: '16px', marginBottom: '4px', position: 'relative',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.05em' }}>You Pay</span>
          {!selectedToken.isNative && (
            <span style={{ fontSize: '11px', color: '#94a3b8' }}>
              Balance: {formattedBalance.toFixed(4)} {selectedToken.symbol}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <input
            type="number"
            value={inputAmount}
            onChange={e => setInputAmount(e.target.value)}
            placeholder="0.00"
            disabled={step !== 'idle' && step !== 'error'}
            style={{ ...INPUT_STYLE, flex: 1, border: 'none', padding: '0' }}
          />
          <button
            onClick={() => setShowTokenSelect(!showTokenSelect)}
            disabled={step !== 'idle' && step !== 'error'}
            style={{
              display: 'flex', alignItems: 'center', gap: '8px',
              padding: '8px 14px', borderRadius: '20px',
              backgroundColor: selectedToken.color + '22',
              border: `1px solid ${selectedToken.color}44`,
              color: '#fff', cursor: 'pointer', fontSize: '14px', fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            <div style={{
              width: '24px', height: '24px', borderRadius: '50%',
              backgroundColor: selectedToken.color,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '10px', fontWeight: 800, color: '#fff',
              overflow: 'hidden',
            }}>
              {selectedToken.logo ? (
                <img
                  src={selectedToken.logo}
                  alt={selectedToken.symbol}
                  style={{ width: '24px', height: '24px', borderRadius: '50%' }}
                  onError={e => { e.target.style.display = 'none'; }}
                />
              ) : selectedToken.symbol.slice(0, 2)}
            </div>
            {selectedToken.symbol}
            <ChevronDown style={{ width: '14px', height: '14px' }} />
          </button>
        </div>
        {!selectedToken.isNative && formattedBalance > 0 && (
          <button
            onClick={() => setInputAmount(formattedBalance.toString())}
            style={{
              marginTop: '8px', fontSize: '11px', color: '#FF007A', background: 'none',
              border: 'none', cursor: 'pointer', fontWeight: 600,
            }}
          >
            MAX
          </button>
        )}
      </div>

      {/* Token Selector Dropdown */}
      {showTokenSelect && (
        <div style={{
          ...CARD, padding: '8px', marginBottom: '4px',
          position: 'absolute', zIndex: 50, left: '0', right: '0',
          maxHeight: '280px', overflowY: 'auto',
        }}>
          <div style={{ padding: '8px 12px', fontSize: '11px', color: '#94a3b8', fontWeight: 600, textTransform: 'uppercase' }}>
            Select Token
          </div>
          {TOKENS.map(token => (
            <button
              key={token.symbol}
              onClick={() => {
                setSelectedToken(token);
                setShowTokenSelect(false);
                setInputAmount('');
                setQuoteAmount(null);
              }}
              style={{
                display: 'flex', alignItems: 'center', gap: '12px', width: '100%',
                padding: '10px 12px', background: 'none', border: 'none',
                cursor: 'pointer', borderRadius: '8px', color: '#fff',
                transition: 'background-color 0.15s',
              }}
              onMouseEnter={e => e.currentTarget.style.backgroundColor = '#1e2130'}
              onMouseLeave={e => e.currentTarget.style.backgroundColor = 'transparent'}
            >
              <div style={{
                width: '32px', height: '32px', borderRadius: '50%',
                backgroundColor: token.color,
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                overflow: 'hidden',
              }}>
                {token.logo ? (
                  <img src={token.logo} alt={token.symbol} style={{ width: '32px', height: '32px', borderRadius: '50%' }} onError={e => { e.target.style.display = 'none'; }} />
                ) : (
                  <span style={{ fontSize: '11px', fontWeight: 800, color: '#fff' }}>{token.symbol.slice(0, 2)}</span>
                )}
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: '14px', fontWeight: 600 }}>{token.symbol}</div>
                <div style={{ fontSize: '11px', color: '#94a3b8' }}>{token.name}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Arrow Separator */}
      <div style={{ display: 'flex', justifyContent: 'center', margin: '-8px 0', zIndex: 2, position: 'relative' }}>
        <div style={{
          width: '36px', height: '36px', borderRadius: '10px',
          backgroundColor: '#171923', border: '3px solid #0f1116',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
        }}>
          <ArrowDown style={{ width: '16px', height: '16px', color: '#94a3b8' }} />
        </div>
      </div>

      {/* Output: USDC */}
      <div style={{ ...CARD, padding: '16px', marginBottom: '16px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
          <span style={{ fontSize: '11px', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 600, letterSpacing: '0.05em' }}>You Receive (USDC)</span>
          <span style={{ fontSize: '11px', color: '#4ade80' }}>Deposited to OraclBet</span>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <div style={{ ...INPUT_STYLE, flex: 1, border: 'none', padding: '0', color: quoteAmount ? '#fff' : '#64748b' }}>
            {quoteLoading ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Loader2 style={{ width: '18px', height: '18px', animation: 'spin 1s linear infinite' }} />
                <span style={{ fontSize: '14px', color: '#94a3b8' }}>Getting best price...</span>
              </div>
            ) : quoteAmount ? (
              quoteAmount.toFixed(2)
            ) : (
              '0.00'
            )}
          </div>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '8px',
            padding: '8px 14px', borderRadius: '20px',
            backgroundColor: 'rgba(59,130,246,0.15)',
            border: '1px solid rgba(59,130,246,0.3)',
            fontSize: '14px', fontWeight: 700, color: '#fff',
          }}>
            <div style={{
              width: '24px', height: '24px', borderRadius: '50%',
              backgroundColor: '#3b82f6',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              fontSize: '10px', fontWeight: 800, color: '#fff',
            }}>$</div>
            USDC
          </div>
        </div>
      </div>

      {/* Quote Details */}
      {quoteAmount && inputAmount && step === 'idle' && (
        <div style={{
          ...CARD, padding: '12px 16px', marginBottom: '16px', fontSize: '12px', color: '#94a3b8',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span>Rate</span>
            <span style={{ color: '#fff' }}>
              1 {selectedToken.symbol} = {(quoteAmount / parseFloat(inputAmount)).toFixed(4)} USDC
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span>Pool Fee</span>
            <span>{(bestFee / 10000).toFixed(2)}%</span>
          </div>
          {priceImpact !== null && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
              <span>Price Impact</span>
              <span style={{ color: priceImpact > 1 ? '#f87171' : priceImpact > 0.3 ? '#facc15' : '#4ade80' }}>
                {priceImpact < 0.01 ? '<0.01' : priceImpact.toFixed(2)}%
              </span>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px' }}>
            <span>Min. Received</span>
            <span>{(quoteAmount * (1 - slippage / 100)).toFixed(2)} USDC</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <span>Max Slippage</span>
            <span>{slippage}%</span>
          </div>
          <div style={{
            marginTop: '8px', paddingTop: '8px', borderTop: '1px solid #1e2130',
            display: 'flex', justifyContent: 'space-between',
          }}>
            <span>Destination</span>
            <span style={{ color: '#4ade80', fontWeight: 600 }}>OraclBet Treasury</span>
          </div>
        </div>
      )}

      {/* Quote Error */}
      {quoteError && (
        <div style={{
          backgroundColor: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
          borderRadius: '10px', padding: '10px 14px', marginBottom: '16px',
          display: 'flex', alignItems: 'center', gap: '8px', fontSize: '12px', color: '#f87171',
        }}>
          <AlertTriangle style={{ width: '14px', height: '14px', flexShrink: 0 }} />
          {quoteError}
        </div>
      )}

      {/* Transaction Status */}
      {(step === 'approving' || step === 'swapping' || step === 'verifying') && (
        <div style={{
          ...CARD, padding: '16px', marginBottom: '16px',
          display: 'flex', alignItems: 'center', gap: '12px',
        }}>
          <Loader2 style={{ width: '20px', height: '20px', color: '#FF007A', animation: 'spin 1s linear infinite', flexShrink: 0 }} />
          <div>
            <div style={{ fontSize: '13px', fontWeight: 600, color: '#fff', marginBottom: '2px' }}>
              {step === 'approving' && `Approving ${selectedToken.symbol}...`}
              {step === 'swapping' && 'Executing swap via Uniswap V3...'}
              {step === 'verifying' && 'Verifying deposit on-chain...'}
            </div>
            <div style={{ fontSize: '11px', color: '#94a3b8' }}>
              {step === 'approving' && 'Confirm the approval transaction in your wallet'}
              {step === 'swapping' && 'Confirm the swap transaction in your wallet'}
              {step === 'verifying' && 'Waiting for block confirmation and backend verification'}
            </div>
          </div>
        </div>
      )}

      {/* Success */}
      {step === 'done' && (
        <div style={{
          backgroundColor: 'rgba(74,222,128,0.08)', border: '1px solid rgba(74,222,128,0.2)',
          borderRadius: '10px', padding: '16px', marginBottom: '16px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <CheckCircle style={{ width: '18px', height: '18px', color: '#4ade80' }} />
            <span style={{ fontSize: '14px', fontWeight: 700, color: '#4ade80' }}>Swap & Deposit Successful!</span>
          </div>
          <p style={{ fontSize: '12px', color: '#86efac', marginBottom: '8px' }}>
            Your USDC has been deposited to your OraclBet balance. You can start trading immediately.
          </p>
          {txHash && (
            <a
              href={`https://polygonscan.com/tx/${txHash}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '11px', color: '#60a5fa', display: 'flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
            >
              View on PolygonScan <ExternalLink style={{ width: '11px', height: '11px' }} />
            </a>
          )}
          <button
            onClick={resetState}
            style={{
              marginTop: '12px', padding: '8px 16px', borderRadius: '8px',
              backgroundColor: 'rgba(74,222,128,0.15)', border: '1px solid rgba(74,222,128,0.3)',
              color: '#4ade80', cursor: 'pointer', fontSize: '12px', fontWeight: 600,
            }}
          >
            Make Another Swap
          </button>
        </div>
      )}

      {/* Error */}
      {step === 'error' && (
        <div style={{
          backgroundColor: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)',
          borderRadius: '10px', padding: '16px', marginBottom: '16px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <AlertTriangle style={{ width: '18px', height: '18px', color: '#f87171' }} />
            <span style={{ fontSize: '14px', fontWeight: 700, color: '#f87171' }}>Swap Failed</span>
          </div>
          <p style={{ fontSize: '12px', color: '#fca5a5', marginBottom: '8px' }}>{errorMsg}</p>
          <button
            onClick={resetState}
            style={{
              padding: '8px 16px', borderRadius: '8px',
              backgroundColor: 'rgba(248,113,113,0.15)', border: '1px solid rgba(248,113,113,0.3)',
              color: '#f87171', cursor: 'pointer', fontSize: '12px', fontWeight: 600,
            }}
          >
            Try Again
          </button>
        </div>
      )}

      {/* Swap Button */}
      {(step === 'idle') && (
        <button
          onClick={handleSwap}
          disabled={!inputAmount || !quoteAmount || parseFloat(inputAmount) <= 0 || quoteLoading}
          style={{
            width: '100%', padding: '16px', borderRadius: '12px',
            fontSize: '16px', fontWeight: 700, cursor: 'pointer',
            transition: 'all 0.2s', border: 'none',
            backgroundColor: (!inputAmount || !quoteAmount) ? '#1e2130' : '#FF007A',
            color: (!inputAmount || !quoteAmount) ? '#64748b' : '#fff',
            opacity: (!inputAmount || !quoteAmount) ? 0.6 : 1,
          }}
        >
          {!inputAmount ? 'Enter an amount' :
           quoteLoading ? 'Fetching quote...' :
           !quoteAmount ? 'No liquidity available' :
           `Swap ${selectedToken.symbol} → USDC & Deposit`}
        </button>
      )}

      {/* Powered by Uniswap */}
      <div style={{
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        gap: '6px', marginTop: '16px', opacity: 0.5,
      }}>
        <svg width="16" height="16" viewBox="0 0 48 48" fill="none">
          <path d="M24 4C12.95 4 4 12.95 4 24s8.95 20 20 20 20-8.95 20-20S35.05 4 24 4z" fill="#FF007A"/>
        </svg>
        <span style={{ fontSize: '11px', color: '#94a3b8' }}>Powered by Uniswap V3 on Polygon</span>
      </div>

      {/* CSS animation for spinner */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
}
