import { useState, useEffect, useCallback } from 'react';
import { useAccount, useWriteContract, useWaitForTransactionReceipt, useSwitchChain, useReadContract } from 'wagmi';
import { parseUnits, formatUnits, encodeFunctionData } from 'viem';
import { Loader2, ArrowRight, CheckCircle, Clock, AlertTriangle, ExternalLink, ArrowRightLeft } from 'lucide-react';
import api from '../utils/api';

// CCIP Router addresses per chain
const CCIP_ROUTERS = {
  1:     '0x80226fc0Ee2b096224EeAc085Bb9a8cba1146f7D', // Ethereum
  42161: '0x141fa059441E0ca23ce184B6A78bafD2A517DdE8', // Arbitrum
  8453:  '0x881e3A65B4d4a04dD529061dd0071cf975F58bCD', // Base
};

// CCIP Chain selectors (Chainlink's internal chain IDs)
const CCIP_CHAIN_SELECTORS = {
  1:     '5009297550715157269',  // Ethereum
  42161: '4949039107694359620',  // Arbitrum
  8453:  '15971525489660198786', // Base
  137:   '4051577828743386545',  // Polygon (destination)
};

// USDC addresses per chain
const USDC_ADDRESSES = {
  1:     '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48', // Ethereum
  42161: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831', // Arbitrum
  8453:  '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913', // Base
  137:   '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359', // Polygon
};

// CCIP BnM (burn & mint) token pools — USDC uses these for CCIP transfers
const CCIP_TOKEN_POOLS = {
  1:     '0x0a26EEB8DD5C8eDcBFAee52d45201D0F3d8A05B4', // Ethereum
  42161: '0x34F6F71cCa9e7E4e02092C68cAFA0833aaff3096', // Arbitrum
  8453:  '0x0a2d6d47AB71d498C15F1896e44562a7aF239Dd4', // Base
};

const PLATFORM_TREASURY = '0x914e91340EDbb2D218fF93021D08B64FF8582116';

const SOURCE_CHAINS = [
  { chainId: 1, name: 'Ethereum', icon: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png', color: '#627EEA', estimatedTime: '15-20 min', avgFee: '$3-8' },
  { chainId: 42161, name: 'Arbitrum', icon: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/arbitrum/info/logo.png', color: '#28A0F0', estimatedTime: '5-10 min', avgFee: '$0.50-2' },
  { chainId: 8453, name: 'Base', icon: 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/base/info/logo.png', color: '#0052FF', estimatedTime: '5-10 min', avgFee: '$0.50-2' },
];

// ERC20 approve ABI
const ERC20_ABI = [
  {
    name: 'approve',
    type: 'function',
    stateMutability: 'nonpayable',
    inputs: [{ name: 'spender', type: 'address' }, { name: 'amount', type: 'uint256' }],
    outputs: [{ type: 'bool' }],
  },
  {
    name: 'allowance',
    type: 'function',
    stateMutability: 'view',
    inputs: [{ name: 'owner', type: 'address' }, { name: 'spender', type: 'address' }],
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

// CCIP Router ABI (only what we need)
const CCIP_ROUTER_ABI = [
  {
    name: 'getFee',
    type: 'function',
    stateMutability: 'view',
    inputs: [
      { name: 'destinationChainSelector', type: 'uint64' },
      {
        name: 'message',
        type: 'tuple',
        components: [
          { name: 'receiver', type: 'bytes' },
          { name: 'data', type: 'bytes' },
          { name: 'tokenAmounts', type: 'tuple[]', components: [
            { name: 'token', type: 'address' },
            { name: 'amount', type: 'uint256' },
          ]},
          { name: 'feeToken', type: 'address' },
          { name: 'extraArgs', type: 'bytes' },
        ],
      },
    ],
    outputs: [{ type: 'uint256' }],
  },
  {
    name: 'ccipSend',
    type: 'function',
    stateMutability: 'payable',
    inputs: [
      { name: 'destinationChainSelector', type: 'uint64' },
      {
        name: 'message',
        type: 'tuple',
        components: [
          { name: 'receiver', type: 'bytes' },
          { name: 'data', type: 'bytes' },
          { name: 'tokenAmounts', type: 'tuple[]', components: [
            { name: 'token', type: 'address' },
            { name: 'amount', type: 'uint256' },
          ]},
          { name: 'feeToken', type: 'address' },
          { name: 'extraArgs', type: 'bytes' },
        ],
      },
    ],
    outputs: [{ name: 'messageId', type: 'bytes32' }],
  },
];

export default function CrossChainDeposit({ onSuccess }) {
  const { address, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  const [selectedChain, setSelectedChain] = useState(null);
  const [amount, setAmount] = useState('');
  const [step, setStep] = useState('select'); // select, approve, send, pending, complete
  const [error, setError] = useState('');
  const [txHash, setTxHash] = useState('');
  const [messageId, setMessageId] = useState('');
  const [estimatedFee, setEstimatedFee] = useState(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [pendingMessages, setPendingMessages] = useState([]);

  // Fetch pending cross-chain messages
  useEffect(() => {
    const fetchPending = async () => {
      try {
        const res = await api.get('/wallet/ccip-messages');
        setPendingMessages(res.data || []);
      } catch {}
    };
    fetchPending();
    const interval = setInterval(fetchPending, 30000);
    return () => clearInterval(interval);
  }, []);

  // Build the CCIP message struct
  const buildCcipMessage = useCallback((depositAmount) => {
    if (!selectedChain || !depositAmount) return null;
    const amountWei = parseUnits(depositAmount, 6); // USDC has 6 decimals
    const usdcAddress = USDC_ADDRESSES[selectedChain.chainId];

    return {
      receiver: `0x${PLATFORM_TREASURY.slice(2).padStart(64, '0')}`, // abi.encode(address)
      data: '0x', // no extra data
      tokenAmounts: [{ token: usdcAddress, amount: amountWei }],
      feeToken: '0x0000000000000000000000000000000000000000', // pay in native token
      extraArgs: '0x97a657c90000000000000000000000000000000000000000000000000000000000030d40', // gasLimit 200000
    };
  }, [selectedChain]);

  // Estimate CCIP fee
  const estimateFee = useCallback(async () => {
    if (!selectedChain || !amount || parseFloat(amount) <= 0) {
      setEstimatedFee(null);
      return;
    }
    setFeeLoading(true);
    try {
      // Use backend to estimate (avoids chain switching just for fee query)
      const res = await api.post('/wallet/ccip-estimate', {
        sourceChainId: selectedChain.chainId,
        amount: parseFloat(amount),
      });
      setEstimatedFee(res.data);
    } catch (err) {
      // Fallback: show average fee
      setEstimatedFee({
        feeNative: selectedChain.avgFee,
        feeUsd: selectedChain.avgFee,
        estimated: true,
      });
    } finally {
      setFeeLoading(false);
    }
  }, [selectedChain, amount]);

  useEffect(() => {
    const timer = setTimeout(estimateFee, 500);
    return () => clearTimeout(timer);
  }, [estimateFee]);

  const handleChainSelect = (chain) => {
    setSelectedChain(chain);
    setStep('select');
    setError('');
    setTxHash('');
    setMessageId('');
  };

  const handleDeposit = async () => {
    const depositAmount = parseFloat(amount);
    if (!depositAmount || depositAmount <= 0) {
      setError('Enter a valid amount');
      return;
    }
    if (depositAmount < 1) {
      setError('Minimum deposit is $1 USDC');
      return;
    }
    if (!selectedChain) {
      setError('Select a source chain');
      return;
    }
    if (!address) {
      setError('Connect your wallet first');
      return;
    }

    setError('');
    setProcessing(true);

    try {
      // Step 1: Switch to source chain if needed
      if (chainId !== selectedChain.chainId) {
        setStep('approve');
        await switchChainAsync({ chainId: selectedChain.chainId });
        // Brief wait for chain switch
        await new Promise(r => setTimeout(r, 1500));
      }

      // Step 2: Approve USDC for CCIP Router
      setStep('approve');
      const usdcAddress = USDC_ADDRESSES[selectedChain.chainId];
      const routerAddress = CCIP_ROUTERS[selectedChain.chainId];
      const amountWei = parseUnits(amount, 6);

      const approveTx = await writeContractAsync({
        address: usdcAddress,
        abi: ERC20_ABI,
        functionName: 'approve',
        args: [routerAddress, amountWei],
      });

      // Wait for approval
      await new Promise(r => setTimeout(r, 5000));

      // Step 3: Send via CCIP
      setStep('send');
      const ccipMessage = buildCcipMessage(amount);
      const destSelector = BigInt(CCIP_CHAIN_SELECTORS[137]); // Polygon

      const sendTx = await writeContractAsync({
        address: routerAddress,
        abi: CCIP_ROUTER_ABI,
        functionName: 'ccipSend',
        args: [destSelector, ccipMessage],
        value: parseUnits('0.01', 18), // Estimated max fee in native token
      });

      setTxHash(sendTx);
      setStep('pending');

      // Step 4: Track the message via backend
      try {
        const res = await api.post('/wallet/ccip-track', {
          txHash: sendTx,
          sourceChainId: selectedChain.chainId,
          amount: depositAmount,
          messageId: '', // Will be extracted from tx receipt
        });
        if (res.data?.messageId) setMessageId(res.data.messageId);
      } catch {}

      // Poll for completion
      const pollInterval = setInterval(async () => {
        try {
          const res = await api.get(`/wallet/ccip-status/${sendTx}`);
          if (res.data?.status === 'completed') {
            clearInterval(pollInterval);
            setStep('complete');
            onSuccess?.();
          }
        } catch {}
      }, 15000);

      // Auto-clear poll after 30 min
      setTimeout(() => clearInterval(pollInterval), 30 * 60 * 1000);

    } catch (err) {
      if (err?.code === 'ACTION_REJECTED' || err?.name === 'UserRejectedRequestError') {
        setError('Transaction rejected by user');
      } else {
        setError(err?.shortMessage || err?.message || 'Transaction failed');
      }
      setStep('select');
    } finally {
      setProcessing(false);
    }
  };

  const getExplorerUrl = (chainId, hash) => {
    const explorers = {
      1: 'https://etherscan.io/tx/',
      42161: 'https://arbiscan.io/tx/',
      8453: 'https://basescan.org/tx/',
      137: 'https://polygonscan.com/tx/',
    };
    return `${explorers[chainId] || ''}${hash}`;
  };

  return (
    <div style={{ marginTop: '24px' }}>
      {/* Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        marginBottom: '16px',
      }}>
        <ArrowRightLeft style={{ width: '18px', height: '18px', color: '#2563eb' }} />
        <h3 style={{ fontSize: '15px', fontWeight: 700, color: '#e2e8f0', margin: 0 }}>
          Cross-Chain Deposit via Chainlink CCIP
        </h3>
        <span style={{
          fontSize: '10px',
          fontWeight: 700,
          color: '#2563eb',
          backgroundColor: 'rgba(37,99,235,0.1)',
          padding: '2px 8px',
          borderRadius: '4px',
          textTransform: 'uppercase',
          letterSpacing: '0.5px',
        }}>
          Powered by Chainlink
        </span>
      </div>

      {/* Info banner */}
      <div style={{
        backgroundColor: 'rgba(37,99,235,0.06)',
        border: '1px solid rgba(37,99,235,0.15)',
        borderRadius: '10px',
        padding: '14px',
        marginBottom: '20px',
      }}>
        <p style={{ fontSize: '13px', color: '#93c5fd', lineHeight: 1.6, margin: 0 }}>
          Deposit USDC from Ethereum, Arbitrum, or Base directly to your OraclBet account on Polygon.
          Cross-chain transfers are secured by Chainlink CCIP (Cross-Chain Interoperability Protocol).
        </p>
      </div>

      {/* Source chain selector */}
      <div style={{ marginBottom: '20px' }}>
        <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600, marginBottom: '8px', display: 'block' }}>
          Select Source Chain
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
          {SOURCE_CHAINS.map(chain => (
            <button
              key={chain.chainId}
              onClick={() => handleChainSelect(chain)}
              disabled={processing}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '8px',
                padding: '16px 12px',
                borderRadius: '12px',
                cursor: processing ? 'not-allowed' : 'pointer',
                transition: 'all 0.15s',
                border: selectedChain?.chainId === chain.chainId
                  ? `2px solid ${chain.color}`
                  : '1px solid #1e2130',
                backgroundColor: selectedChain?.chainId === chain.chainId
                  ? `${chain.color}10`
                  : '#0f1116',
                opacity: processing ? 0.5 : 1,
              }}
            >
              <img
                src={chain.icon}
                alt={chain.name}
                style={{ width: '28px', height: '28px', borderRadius: '50%' }}
                onError={(e) => { e.target.style.display = 'none'; }}
              />
              <span style={{
                fontSize: '13px',
                fontWeight: 600,
                color: selectedChain?.chainId === chain.chainId ? '#fff' : '#94a3b8',
              }}>
                {chain.name}
              </span>
              <span style={{ fontSize: '11px', color: '#64748b' }}>
                ~{chain.estimatedTime}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Amount input */}
      {selectedChain && (
        <div style={{ marginBottom: '20px', maxWidth: '400px' }}>
          <label style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 600, marginBottom: '8px', display: 'block' }}>
            Amount (USDC)
          </label>
          <div style={{ position: 'relative' }}>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              min="1"
              step="0.01"
              disabled={processing}
              style={{
                width: '100%',
                padding: '12px 70px 12px 14px',
                fontSize: '16px',
                fontWeight: 600,
                color: '#fff',
                backgroundColor: '#0f1116',
                border: '1px solid #1e2130',
                borderRadius: '10px',
                outline: 'none',
                boxSizing: 'border-box',
              }}
              onFocus={(e) => e.target.style.borderColor = '#3b82f6'}
              onBlur={(e) => e.target.style.borderColor = '#1e2130'}
            />
            <span style={{
              position: 'absolute',
              right: '14px',
              top: '50%',
              transform: 'translateY(-50%)',
              fontSize: '13px',
              fontWeight: 600,
              color: '#64748b',
            }}>
              USDC
            </span>
          </div>

          {/* Quick amounts */}
          <div style={{ display: 'flex', gap: '6px', marginTop: '8px' }}>
            {[10, 50, 100, 500].map(v => (
              <button
                key={v}
                onClick={() => setAmount(String(v))}
                disabled={processing}
                style={{
                  padding: '4px 12px',
                  fontSize: '12px',
                  fontWeight: 500,
                  color: '#94a3b8',
                  backgroundColor: '#171923',
                  border: '1px solid #1e2130',
                  borderRadius: '6px',
                  cursor: processing ? 'not-allowed' : 'pointer',
                }}
              >
                ${v}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Fee estimate */}
      {selectedChain && amount && parseFloat(amount) > 0 && (
        <div style={{
          padding: '14px',
          backgroundColor: '#0f1116',
          border: '1px solid #1e2130',
          borderRadius: '10px',
          marginBottom: '20px',
          maxWidth: '400px',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>Route</span>
            <span style={{ fontSize: '12px', color: '#e2e8f0', display: 'flex', alignItems: 'center', gap: '6px' }}>
              {selectedChain.name} <ArrowRight style={{ width: '12px', height: '12px', color: '#64748b' }} /> Polygon
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>Amount</span>
            <span style={{ fontSize: '12px', color: '#e2e8f0' }}>{parseFloat(amount).toFixed(2)} USDC</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>CCIP Fee</span>
            <span style={{ fontSize: '12px', color: '#f59e0b' }}>
              {feeLoading ? (
                <Loader2 style={{ width: '12px', height: '12px' }} className="animate-spin" />
              ) : estimatedFee?.estimated ? (
                `~${selectedChain.avgFee}`
              ) : estimatedFee?.feeUsd ? (
                `~$${estimatedFee.feeUsd}`
              ) : (
                `~${selectedChain.avgFee}`
              )}
            </span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
            <span style={{ fontSize: '12px', color: '#94a3b8' }}>Estimated Time</span>
            <span style={{ fontSize: '12px', color: '#e2e8f0' }}>{selectedChain.estimatedTime}</span>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #1e2130', paddingTop: '8px' }}>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#e2e8f0' }}>You Receive</span>
            <span style={{ fontSize: '13px', fontWeight: 600, color: '#22c55e' }}>{parseFloat(amount).toFixed(2)} USDC</span>
          </div>
        </div>
      )}

      {/* Error */}
      {error && (
        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          padding: '10px 14px',
          backgroundColor: 'rgba(239,68,68,0.08)',
          border: '1px solid rgba(239,68,68,0.2)',
          borderRadius: '8px',
          marginBottom: '16px',
          maxWidth: '400px',
        }}>
          <AlertTriangle style={{ width: '14px', height: '14px', color: '#f87171', flexShrink: 0 }} />
          <span style={{ fontSize: '13px', color: '#f87171' }}>{error}</span>
        </div>
      )}

      {/* Progress steps */}
      {processing && (
        <div style={{
          padding: '16px',
          backgroundColor: 'rgba(37,99,235,0.06)',
          border: '1px solid rgba(37,99,235,0.15)',
          borderRadius: '10px',
          marginBottom: '16px',
          maxWidth: '400px',
        }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {['approve', 'send', 'pending'].map((s, i) => {
              const labels = {
                approve: 'Approving USDC for CCIP Router...',
                send: 'Sending cross-chain message...',
                pending: 'Waiting for CCIP delivery...',
              };
              const isActive = step === s;
              const isDone = ['approve', 'send', 'pending', 'complete'].indexOf(step) > i;
              return (
                <div key={s} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {isDone ? (
                    <CheckCircle style={{ width: '16px', height: '16px', color: '#22c55e', flexShrink: 0 }} />
                  ) : isActive ? (
                    <Loader2 style={{ width: '16px', height: '16px', color: '#3b82f6', flexShrink: 0 }} className="animate-spin" />
                  ) : (
                    <div style={{ width: '16px', height: '16px', borderRadius: '50%', border: '1px solid #374151', flexShrink: 0 }} />
                  )}
                  <span style={{
                    fontSize: '13px',
                    color: isDone ? '#22c55e' : isActive ? '#3b82f6' : '#64748b',
                    fontWeight: isActive ? 600 : 400,
                  }}>
                    {labels[s]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Success */}
      {step === 'complete' && (
        <div style={{
          padding: '16px',
          backgroundColor: 'rgba(34,197,94,0.08)',
          border: '1px solid rgba(34,197,94,0.2)',
          borderRadius: '10px',
          marginBottom: '16px',
          maxWidth: '400px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
            <CheckCircle style={{ width: '18px', height: '18px', color: '#22c55e' }} />
            <span style={{ fontSize: '14px', fontWeight: 600, color: '#22c55e' }}>Deposit Complete!</span>
          </div>
          <p style={{ fontSize: '13px', color: '#86efac', margin: 0 }}>
            {parseFloat(amount).toFixed(2)} USDC has been credited to your trading balance.
          </p>
          {txHash && (
            <a
              href={getExplorerUrl(selectedChain?.chainId, txHash)}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '12px', color: '#60a5fa', display: 'inline-flex', alignItems: 'center', gap: '4px', marginTop: '8px' }}
            >
              View on Explorer <ExternalLink style={{ width: '11px', height: '11px' }} />
            </a>
          )}
        </div>
      )}

      {/* Send button */}
      {selectedChain && step !== 'complete' && (
        <button
          onClick={handleDeposit}
          disabled={processing || !amount || parseFloat(amount) <= 0}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '12px 24px',
            fontSize: '14px',
            fontWeight: 600,
            color: '#fff',
            backgroundColor: processing || !amount || parseFloat(amount) <= 0 ? '#1e3a5f' : '#2563eb',
            border: 'none',
            borderRadius: '10px',
            cursor: processing || !amount || parseFloat(amount) <= 0 ? 'not-allowed' : 'pointer',
            transition: 'all 0.15s',
            opacity: processing || !amount || parseFloat(amount) <= 0 ? 0.5 : 1,
            maxWidth: '400px',
            width: '100%',
            justifyContent: 'center',
          }}
        >
          {processing ? (
            <Loader2 style={{ width: '16px', height: '16px' }} className="animate-spin" />
          ) : (
            <ArrowRightLeft style={{ width: '16px', height: '16px' }} />
          )}
          {processing
            ? 'Processing Cross-Chain Transfer...'
            : `Bridge ${amount ? parseFloat(amount).toFixed(2) : '0.00'} USDC from ${selectedChain.name}`
          }
        </button>
      )}

      {/* CCIP security badge */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        marginTop: '16px',
        padding: '10px 14px',
        backgroundColor: 'rgba(37,99,235,0.04)',
        borderRadius: '8px',
        maxWidth: '400px',
      }}>
        <img
          src="https://chain.link/badge-marketplace/badge-blue.svg"
          alt="Chainlink"
          style={{ height: '18px' }}
          onError={(e) => { e.target.style.display = 'none'; }}
        />
        <span style={{ fontSize: '11px', color: '#64748b', lineHeight: 1.4 }}>
          Secured by Chainlink CCIP — the industry-standard cross-chain protocol.
          Transfers are verified by the Chainlink DON (Decentralized Oracle Network).
        </span>
      </div>

      {/* Pending messages */}
      {pendingMessages.length > 0 && (
        <div style={{ marginTop: '20px', maxWidth: '400px' }}>
          <h4 style={{ fontSize: '13px', fontWeight: 600, color: '#94a3b8', marginBottom: '10px' }}>
            Pending Cross-Chain Transfers
          </h4>
          {pendingMessages.map((msg, i) => (
            <div
              key={i}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 14px',
                backgroundColor: '#0f1116',
                border: '1px solid #1e2130',
                borderRadius: '8px',
                marginBottom: '6px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <Clock style={{ width: '14px', height: '14px', color: '#f59e0b' }} />
                <span style={{ fontSize: '13px', color: '#e2e8f0' }}>${msg.amount} USDC</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ fontSize: '11px', color: '#64748b' }}>
                  {msg.source_chain} → Polygon
                </span>
                <Loader2 style={{ width: '12px', height: '12px', color: '#f59e0b' }} className="animate-spin" />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
