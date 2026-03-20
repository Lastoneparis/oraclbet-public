import { useAppKit, useAppKitAccount } from '@reown/appkit/react';
import { useAccount, useDisconnect, useSignMessage, useBalance } from 'wagmi';
import { useEffect, useRef, useState, useCallback } from 'react';
import api from '../utils/api';

const USDC_ADDRS = {
  137: '0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359',
  1: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  8453: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913',
  42161: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831',
};
const USDCE_ADDRS = { 137: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' };
const USDT_ADDRS = {
  137: '0xc2132D05D31c914a87C6611C10748AEb04B58e8F',
  1: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
  42161: '0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9',
};

export default function WalletConnect({ variant = 'navbar' }) {
  const { address, isConnected, chainId } = useAccount();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();
  const { open } = useAppKit();
  const prevAddressRef = useRef(null);
  const [verifying, setVerifying] = useState(false);

  const handleDisconnect = useCallback(async () => {
    try {
      await api.post('/wallet/disconnect-wallet').catch(() => {});
    } catch {}
    try {
      await disconnect();
    } catch (err) {
      console.warn('Wallet disconnect error:', err);
    }
    prevAddressRef.current = null;
  }, [disconnect]);

  // Fetch on-chain stablecoin balances
  const { data: usdcBal } = useBalance({
    address,
    token: chainId ? USDC_ADDRS[chainId] : undefined,
    query: { enabled: !!address && !!USDC_ADDRS[chainId] },
  });
  const { data: usdceBal } = useBalance({
    address,
    token: chainId ? USDCE_ADDRS[chainId] : undefined,
    query: { enabled: !!address && !!USDCE_ADDRS[chainId] },
  });
  const { data: usdtBal } = useBalance({
    address,
    token: chainId ? USDT_ADDRS[chainId] : undefined,
    query: { enabled: !!address && !!USDT_ADDRS[chainId] },
  });
  const stableBalance = parseFloat(usdcBal?.formatted || '0')
    + parseFloat(usdceBal?.formatted || '0')
    + parseFloat(usdtBal?.formatted || '0');

  // Verify wallet ownership with EIP-712 signature and notify backend
  const verifyAndConnect = useCallback(async (walletAddress) => {
    try {
      setVerifying(true);
      const { data: challenge } = await api.get('/wallet/challenge');
      const signature = await signMessageAsync({ message: challenge.message });
      await api.post('/wallet/connect-wallet', {
        wallet_address: walletAddress,
        signature,
        message: challenge.message,
        nonce: challenge.nonce,
      });
    } catch (err) {
      if (err?.code === 'ACTION_REJECTED' || err?.name === 'UserRejectedRequestError') {
        handleDisconnect();
      }
      console.error('Wallet verification:', err?.response?.data?.error || err?.message);
    } finally {
      setVerifying(false);
    }
  }, [signMessageAsync, handleDisconnect]);

  // Track previous connected state to detect disconnect
  const wasConnectedRef = useRef(false);

  useEffect(() => {
    if (isConnected && address && address !== prevAddressRef.current) {
      prevAddressRef.current = address;
      wasConnectedRef.current = true;
      verifyAndConnect(address);
    }
    if (!isConnected && wasConnectedRef.current) {
      // Wallet was disconnected — notify backend
      wasConnectedRef.current = false;
      prevAddressRef.current = null;
      api.post('/wallet/disconnect-wallet').catch(() => {});
    }
  }, [isConnected, address, verifyAndConnect]);

  // Shorten address for display
  const shortAddress = address
    ? `${address.slice(0, 6)}...${address.slice(-4)}`
    : '';

  if (!isConnected) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <button
          onClick={() => open()}
          type="button"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            padding: variant === 'navbar' ? '6px 14px' : '10px 20px',
            fontSize: variant === 'navbar' ? '13px' : '14px',
            fontWeight: 600,
            color: '#ffffff',
            backgroundColor: '#2563eb',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            transition: 'background-color 0.15s',
            whiteSpace: 'nowrap',
          }}
          onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = '#1d4ed8')}
          onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = '#2563eb')}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 12V7H5a2 2 0 0 1 0-4h14v4" />
            <path d="M3 5v14a2 2 0 0 0 2 2h16v-5" />
            <path d="M18 12a2 2 0 0 0 0 4h4v-4Z" />
          </svg>
          Connect Wallet
        </button>
        <ReownBadge />
      </div>
    );
  }

  // Check for wrong network (not Polygon 137)
  if (chainId && chainId !== 137) {
    return (
      <button
        onClick={() => open({ view: 'Networks' })}
        type="button"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '6px 14px',
          fontSize: '13px',
          fontWeight: 600,
          color: '#f87171',
          backgroundColor: 'rgba(239, 68, 68, 0.1)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          borderRadius: '8px',
          cursor: 'pointer',
        }}
      >
        Wrong network
      </button>
    );
  }

  if (variant === 'full') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
          <button
            onClick={() => open({ view: 'Networks' })}
            type="button"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              fontSize: '12px',
              fontWeight: 600,
              color: '#94a3b8',
              backgroundColor: '#171923',
              border: '1px solid #1e2130',
              borderRadius: '6px',
              cursor: 'pointer',
            }}
          >
            <div style={{
              width: 16,
              height: 16,
              borderRadius: 999,
              overflow: 'hidden',
              background: '#7b3fe4',
            }}>
              <img
                alt="Polygon"
                src="https://assets.coingecko.com/coins/images/4713/small/polygon.png"
                style={{ width: 16, height: 16 }}
              />
            </div>
            Polygon
          </button>

          <code style={{
            padding: '6px 12px',
            fontSize: '13px',
            fontFamily: 'monospace',
            color: '#60a5fa',
            backgroundColor: '#0f1116',
            border: '1px solid #1e2130',
            borderRadius: '8px',
          }}>
            {address}
          </code>

          <span style={{
            fontSize: '13px',
            color: '#22c55e',
            fontWeight: 500,
          }}>
            {stableBalance > 0 ? `($${stableBalance.toFixed(2)} USDC)` : ''}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={handleDisconnect}
            type="button"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: 500,
              color: '#f87171',
              backgroundColor: 'rgba(239, 68, 68, 0.08)',
              border: '1px solid rgba(239, 68, 68, 0.15)',
              borderRadius: '8px',
              cursor: 'pointer',
              transition: 'background-color 0.15s',
            }}
            onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.15)')}
            onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'rgba(239, 68, 68, 0.08)')}
          >
            Disconnect Wallet
          </button>
          <ReownBadge />
        </div>
      </div>
    );
  }

  // Navbar variant (compact)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
      <button
        onClick={() => open({ view: 'Networks' })}
        type="button"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '4px',
          padding: '5px 8px',
          fontSize: '12px',
          color: '#94a3b8',
          backgroundColor: '#171923',
          border: '1px solid #1e2130',
          borderRadius: '6px',
          cursor: 'pointer',
        }}
      >
        <div style={{
          width: 14,
          height: 14,
          borderRadius: 999,
          overflow: 'hidden',
          background: '#7b3fe4',
        }}>
          <img
            alt="Polygon"
            src="https://assets.coingecko.com/coins/images/4713/small/polygon.png"
            style={{ width: 14, height: 14 }}
          />
        </div>
      </button>

      <button
        onClick={() => open()}
        type="button"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          padding: '5px 12px',
          fontSize: '13px',
          fontWeight: 500,
          color: '#e2e8f0',
          fontFamily: 'monospace',
          backgroundColor: '#171923',
          border: '1px solid #1e2130',
          borderRadius: '8px',
          cursor: 'pointer',
        }}
      >
        {shortAddress}
        {stableBalance > 0 ? ` ($${stableBalance.toFixed(2)})` : ''}
      </button>

      <button
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleDisconnect();
        }}
        type="button"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '30px',
          height: '30px',
          padding: 0,
          fontSize: '14px',
          color: '#64748b',
          backgroundColor: 'transparent',
          border: '1px solid #1e2130',
          borderRadius: '6px',
          cursor: 'pointer',
          transition: 'all 0.15s',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.color = '#f87171';
          e.currentTarget.style.borderColor = '#f8717130';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.color = '#64748b';
          e.currentTarget.style.borderColor = '#1e2130';
        }}
        title="Disconnect wallet"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 6 6 18" />
          <path d="m6 6 12 12" />
        </svg>
      </button>

      <ReownBadge compact />
    </div>
  );
}

function ReownBadge({ compact = false }) {
  return (
    <a
      href="https://reown.com"
      target="_blank"
      rel="noopener noreferrer"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: compact ? '2px 6px' : '3px 8px',
        fontSize: compact ? '9px' : '10px',
        color: '#64748b',
        backgroundColor: 'rgba(100, 116, 139, 0.08)',
        border: '1px solid rgba(100, 116, 139, 0.12)',
        borderRadius: '4px',
        textDecoration: 'none',
        whiteSpace: 'nowrap',
        letterSpacing: '0.02em',
        transition: 'color 0.15s',
      }}
      onMouseEnter={(e) => (e.currentTarget.style.color = '#94a3b8')}
      onMouseLeave={(e) => (e.currentTarget.style.color = '#64748b')}
    >
      <svg width={compact ? 10 : 12} height={compact ? 10 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="10" />
        <path d="M8 12h8" />
        <path d="M12 8v8" />
      </svg>
      Powered by Reown
    </a>
  );
}
