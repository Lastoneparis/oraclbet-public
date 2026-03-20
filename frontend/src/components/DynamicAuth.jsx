import { useState, useEffect } from 'react';
import { useDynamicContext, useIsLoggedIn } from '@dynamic-labs/sdk-react-core';
import { Mail, Loader2, CheckCircle, Wallet, AlertCircle } from 'lucide-react';

/**
 * DynamicAuth — Embedded wallet creation for Web2 users.
 * This is an ALTERNATIVE to MetaMask/Reown. It does NOT replace existing wallet flows.
 * After Dynamic creates an embedded wallet, it calls onWalletCreated(address)
 * so the parent (Register.jsx) can proceed with OraclBet registration.
 */
export default function DynamicAuth({ onWalletCreated, onCancel }) {
  const { setShowAuthFlow, primaryWallet, user: dynamicUser } = useDynamicContext();
  const isLoggedIn = useIsLoggedIn();
  const [status, setStatus] = useState('idle'); // idle | connecting | success | error
  const [walletAddress, setWalletAddress] = useState('');
  const [error, setError] = useState('');

  // Watch for Dynamic login completion and wallet creation
  useEffect(() => {
    if (isLoggedIn && primaryWallet?.address) {
      setWalletAddress(primaryWallet.address);
      setStatus('success');
      if (onWalletCreated) {
        onWalletCreated(primaryWallet.address);
      }
    }
  }, [isLoggedIn, primaryWallet?.address, onWalletCreated]);

  const handleOpenDynamic = () => {
    setStatus('connecting');
    setError('');
    try {
      setShowAuthFlow(true);
    } catch (err) {
      setError('Failed to open wallet creation. Please try again.');
      setStatus('error');
    }
  };

  // If Dynamic auth is open and user closes it without completing
  useEffect(() => {
    if (status === 'connecting' && !isLoggedIn) {
      // Give user time — don't immediately reset
      const timeout = setTimeout(() => {
        if (!isLoggedIn) {
          // User may still be in the flow, don't force-reset
        }
      }, 30000);
      return () => clearTimeout(timeout);
    }
  }, [status, isLoggedIn]);

  if (status === 'success') {
    return (
      <div style={{
        padding: '20px',
        backgroundColor: 'rgba(34, 197, 94, 0.08)',
        border: '1px solid rgba(34, 197, 94, 0.2)',
        borderRadius: '12px',
        textAlign: 'center',
      }}>
        <CheckCircle style={{ width: '32px', height: '32px', color: '#4ade80', margin: '0 auto 12px' }} />
        <p style={{ color: '#4ade80', fontWeight: 600, fontSize: '15px', marginBottom: '6px' }}>
          Wallet Created Successfully
        </p>
        <p style={{
          color: '#94a3b8',
          fontSize: '12px',
          fontFamily: 'monospace',
          backgroundColor: '#0f1116',
          padding: '8px 12px',
          borderRadius: '8px',
          wordBreak: 'break-all',
          marginTop: '8px',
        }}>
          {walletAddress}
        </p>
        <p style={{ color: '#64748b', fontSize: '11px', marginTop: '8px' }}>
          Polygon Network (MATIC)
        </p>
      </div>
    );
  }

  return (
    <div style={{
      padding: '20px',
      backgroundColor: 'rgba(37, 99, 235, 0.04)',
      border: '1px solid rgba(37, 99, 235, 0.15)',
      borderRadius: '12px',
    }}>
      <div style={{ textAlign: 'center', marginBottom: '16px' }}>
        <Wallet style={{ width: '28px', height: '28px', color: '#60a5fa', margin: '0 auto 8px' }} />
        <p style={{ color: '#e2e8f0', fontSize: '14px', fontWeight: 600, marginBottom: '4px' }}>
          No crypto wallet? No problem.
        </p>
        <p style={{ color: '#64748b', fontSize: '12px' }}>
          Create an embedded wallet instantly with your email, Google, or X account.
        </p>
      </div>

      {error && (
        <div style={{
          marginBottom: '12px',
          padding: '10px',
          backgroundColor: 'rgba(239, 68, 68, 0.08)',
          border: '1px solid rgba(239, 68, 68, 0.2)',
          borderRadius: '8px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '12px',
          color: '#f87171',
        }}>
          <AlertCircle style={{ width: '14px', height: '14px', flexShrink: 0 }} />
          {error}
        </div>
      )}

      {/* Continue with Email (opens Dynamic widget) */}
      <button
        onClick={handleOpenDynamic}
        disabled={status === 'connecting'}
        style={{
          width: '100%',
          padding: '11px 16px',
          backgroundColor: '#1e293b',
          border: '1px solid #334155',
          borderRadius: '10px',
          color: 'white',
          fontSize: '13px',
          fontWeight: 500,
          cursor: status === 'connecting' ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          transition: 'all 0.15s',
          marginBottom: '8px',
          opacity: status === 'connecting' ? 0.6 : 1,
        }}
        onMouseEnter={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#334155'; }}
        onMouseLeave={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#1e293b'; }}
      >
        {status === 'connecting' ? (
          <Loader2 style={{ width: '16px', height: '16px' }} className="animate-spin" />
        ) : (
          <Mail style={{ width: '16px', height: '16px', color: '#60a5fa' }} />
        )}
        {status === 'connecting' ? 'Creating wallet...' : 'Continue with Email'}
      </button>

      <button
        onClick={handleOpenDynamic}
        disabled={status === 'connecting'}
        style={{
          width: '100%',
          padding: '11px 16px',
          backgroundColor: '#1e293b',
          border: '1px solid #334155',
          borderRadius: '10px',
          color: 'white',
          fontSize: '13px',
          fontWeight: 500,
          cursor: status === 'connecting' ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          transition: 'all 0.15s',
          marginBottom: '8px',
          opacity: status === 'connecting' ? 0.6 : 1,
        }}
        onMouseEnter={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#334155'; }}
        onMouseLeave={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#1e293b'; }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
          <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
          <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
          <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
          <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
        </svg>
        Continue with Google
      </button>

      <button
        onClick={handleOpenDynamic}
        disabled={status === 'connecting'}
        style={{
          width: '100%',
          padding: '11px 16px',
          backgroundColor: '#1e293b',
          border: '1px solid #334155',
          borderRadius: '10px',
          color: 'white',
          fontSize: '13px',
          fontWeight: 500,
          cursor: status === 'connecting' ? 'not-allowed' : 'pointer',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '10px',
          transition: 'all 0.15s',
          opacity: status === 'connecting' ? 0.6 : 1,
        }}
        onMouseEnter={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#334155'; }}
        onMouseLeave={(e) => { if (status !== 'connecting') e.target.style.backgroundColor = '#1e293b'; }}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
        </svg>
        Continue with X
      </button>

      {onCancel && (
        <button
          onClick={onCancel}
          style={{
            width: '100%',
            padding: '8px',
            backgroundColor: 'transparent',
            border: 'none',
            color: '#64748b',
            fontSize: '12px',
            cursor: 'pointer',
            marginTop: '8px',
          }}
        >
          Cancel
        </button>
      )}

      <p style={{ color: '#475569', fontSize: '10px', textAlign: 'center', marginTop: '12px' }}>
        Powered by Dynamic.xyz — Embedded wallet on Polygon
      </p>
    </div>
  );
}
