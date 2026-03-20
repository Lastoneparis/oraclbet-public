/**
 * LedgerClearSign — Shows a preview of what the Ledger hardware wallet
 * will display during EIP-712 order signing (Clear Signing).
 *
 * For Ledger users: green badge + full field-by-field preview.
 * For non-Ledger users: informational banner about Clear Signing support.
 */

import { useState, useMemo } from 'react';
import { useAccount, useConnectorClient } from 'wagmi';
import { Shield, Check, ChevronDown, ChevronUp, Monitor, Lock, Info } from 'lucide-react';
import { formatUnits } from 'viem';
import { USDC_DECIMALS, SHARE_DECIMALS } from '../utils/contracts';

/**
 * Detect if the connected wallet is a Ledger device.
 * Checks wagmi connector type/name for Ledger-related identifiers.
 */
function useIsLedger() {
  const { connector } = useAccount();

  return useMemo(() => {
    if (!connector) return false;
    const name = (connector.name || '').toLowerCase();
    const id = (connector.id || '').toLowerCase();

    // Reown AppKit / wagmi connector detection
    return (
      name.includes('ledger') ||
      id.includes('ledger') ||
      // WalletConnect sessions from Ledger Live
      (name.includes('walletconnect') && typeof window !== 'undefined' &&
        window.localStorage?.getItem('walletconnect')?.includes('Ledger'))
    );
  }, [connector]);
}

/**
 * Format a unix timestamp to a human-readable date string.
 */
function formatExpiration(unixTimestamp) {
  if (!unixTimestamp) return 'No expiry';
  const ts = typeof unixTimestamp === 'bigint' ? Number(unixTimestamp) : unixTimestamp;
  const d = new Date(ts * 1000);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * LedgerClearSignBadge — Small inline badge shown in the trade panel
 * when a Ledger is detected.
 */
export function LedgerClearSignBadge() {
  const isLedger = useIsLedger();

  if (!isLedger) return null;

  return (
    <div style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: '5px',
      padding: '4px 10px',
      borderRadius: '6px',
      backgroundColor: 'rgba(34,197,94,0.1)',
      border: '1px solid rgba(34,197,94,0.2)',
      fontSize: '11px',
      fontWeight: 600,
      color: '#4ade80',
    }}>
      <Shield style={{ width: '12px', height: '12px' }} />
      Clear Signing enabled
      <Check style={{ width: '12px', height: '12px' }} />
    </div>
  );
}

/**
 * LedgerScreenPreview — Simulated Ledger device screen showing
 * exactly what fields the user will verify on their hardware wallet.
 */
function LedgerScreenPreview({ fields }) {
  const [currentScreen, setCurrentScreen] = useState(0);
  const totalScreens = fields.length;

  return (
    <div style={{
      backgroundColor: '#000',
      borderRadius: '16px',
      padding: '4px',
      maxWidth: '320px',
      margin: '0 auto',
      border: '2px solid #333',
      boxShadow: '0 4px 24px rgba(0,0,0,0.5)',
    }}>
      {/* Ledger screen header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '8px 16px 4px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          <Monitor style={{ width: '14px', height: '14px', color: '#666' }} />
          <span style={{ fontSize: '10px', color: '#666', fontWeight: 600, letterSpacing: '0.5px' }}>
            LEDGER NANO
          </span>
        </div>
        <span style={{ fontSize: '9px', color: '#555' }}>
          {currentScreen + 1}/{totalScreens}
        </span>
      </div>

      {/* Screen content */}
      <div style={{
        backgroundColor: '#111',
        borderRadius: '12px',
        padding: '16px 20px',
        margin: '4px 8px 8px',
        minHeight: '80px',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'center',
      }}>
        <div style={{
          fontSize: '10px',
          color: '#888',
          textTransform: 'uppercase',
          letterSpacing: '1px',
          marginBottom: '6px',
          fontWeight: 600,
        }}>
          {fields[currentScreen]?.label}
        </div>
        <div style={{
          fontSize: '15px',
          color: '#fff',
          fontWeight: 700,
          wordBreak: 'break-all',
          fontFamily: 'monospace',
        }}>
          {fields[currentScreen]?.value}
        </div>
      </div>

      {/* Navigation dots + arrows */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '12px',
        padding: '4px 0 10px',
      }}>
        <button
          onClick={() => setCurrentScreen(Math.max(0, currentScreen - 1))}
          disabled={currentScreen === 0}
          style={{
            background: 'none',
            border: 'none',
            color: currentScreen === 0 ? '#333' : '#666',
            cursor: currentScreen === 0 ? 'default' : 'pointer',
            padding: '4px',
          }}
        >
          <ChevronDown style={{ width: '16px', height: '16px', transform: 'rotate(90deg)' }} />
        </button>
        <div style={{ display: 'flex', gap: '4px' }}>
          {fields.map((_, i) => (
            <div
              key={i}
              style={{
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                backgroundColor: i === currentScreen ? '#4ade80' : '#333',
                transition: 'background-color 0.2s',
              }}
            />
          ))}
        </div>
        <button
          onClick={() => setCurrentScreen(Math.min(totalScreens - 1, currentScreen + 1))}
          disabled={currentScreen === totalScreens - 1}
          style={{
            background: 'none',
            border: 'none',
            color: currentScreen === totalScreens - 1 ? '#333' : '#666',
            cursor: currentScreen === totalScreens - 1 ? 'default' : 'pointer',
            padding: '4px',
          }}
        >
          <ChevronDown style={{ width: '16px', height: '16px', transform: 'rotate(-90deg)' }} />
        </button>
      </div>
    </div>
  );
}

/**
 * LedgerClearSign — Full component showing what the Ledger will display.
 *
 * Props:
 * @param {Object} orderPreview - The order fields to preview
 * @param {string} orderPreview.side - 'yes' or 'no'
 * @param {number} orderPreview.amount - USDC amount
 * @param {number} orderPreview.shares - Number of shares
 * @param {number} orderPreview.price - Price per share (0-1)
 * @param {string} orderPreview.marketTitle - Human-readable market title
 * @param {string} orderPreview.tokenId - ERC-1155 token ID
 * @param {number} orderPreview.expiration - Unix timestamp
 * @param {string} orderPreview.maker - Maker wallet address
 */
export default function LedgerClearSign({ orderPreview, compact = false }) {
  const isLedger = useIsLedger();
  const { address } = useAccount();
  const [expanded, setExpanded] = useState(false);

  const {
    side = 'yes',
    amount = 0,
    shares = 0,
    price = 0.5,
    marketTitle = '',
    tokenId = '0',
    expiration = 0,
    maker = address || '',
  } = orderPreview || {};

  const sideLabel = side === 'yes' ? 'BUY' : 'BUY';
  const outcomeLabel = side === 'yes' ? 'YES' : 'NO';

  // Build the fields exactly as they'd appear on a Ledger screen
  const ledgerFields = useMemo(() => [
    { label: 'Sign Order', value: `OraclBetExchange v1` },
    { label: 'Your Wallet', value: maker ? `${maker.slice(0, 6)}...${maker.slice(-4)}` : '...' },
    { label: 'Market ID', value: tokenId.toString() },
    { label: 'Amount (USDC)', value: amount > 0 ? `${amount.toFixed(2)} USDC` : '...' },
    { label: 'Shares to Receive', value: shares > 0 ? `${shares.toFixed(2)} shares` : '...' },
    { label: 'Side', value: 'BUY' },
    { label: 'Expires', value: expiration ? formatExpiration(expiration) : 'No expiry' },
    { label: 'Approve', value: 'Hold both buttons' },
  ], [maker, tokenId, amount, shares, expiration]);

  // Human-readable summary line
  const summaryLine = amount > 0 && marketTitle
    ? `${sideLabel} ${shares.toFixed(1)} ${outcomeLabel} shares @ $${price.toFixed(2)} on "${marketTitle}"`
    : null;

  // Compact mode: just the badge + one-liner
  if (compact) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
      }}>
        <LedgerClearSignBadge />
        {isLedger && summaryLine && (
          <div style={{
            fontSize: '11px',
            color: '#94a3b8',
            padding: '6px 10px',
            backgroundColor: 'rgba(34,197,94,0.05)',
            borderRadius: '6px',
            border: '1px solid rgba(34,197,94,0.1)',
          }}>
            <Lock style={{ width: '10px', height: '10px', display: 'inline', marginRight: '4px', verticalAlign: 'middle' }} />
            Your Ledger will show: {summaryLine}
          </div>
        )}
      </div>
    );
  }

  return (
    <div style={{
      backgroundColor: '#0f1116',
      border: '1px solid #2a2d3a',
      borderRadius: '10px',
      overflow: 'hidden',
      marginBottom: '16px',
    }}>
      {/* Header */}
      <button
        onClick={() => setExpanded(!expanded)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '12px 16px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Shield style={{
            width: '16px',
            height: '16px',
            color: isLedger ? '#4ade80' : '#60a5fa',
          }} />
          <span style={{
            fontSize: '13px',
            fontWeight: 600,
            color: isLedger ? '#4ade80' : '#94a3b8',
          }}>
            {isLedger ? 'Ledger Clear Signing' : 'Clear Signing Available'}
          </span>
          {isLedger && (
            <span style={{
              fontSize: '10px',
              padding: '2px 6px',
              borderRadius: '4px',
              backgroundColor: 'rgba(34,197,94,0.15)',
              color: '#4ade80',
              fontWeight: 700,
            }}>
              ACTIVE
            </span>
          )}
        </div>
        {expanded
          ? <ChevronUp style={{ width: '14px', height: '14px', color: '#475569' }} />
          : <ChevronDown style={{ width: '14px', height: '14px', color: '#475569' }} />
        }
      </button>

      {/* Expanded content */}
      {expanded && (
        <div style={{ padding: '0 16px 16px' }}>
          {/* Human-readable summary */}
          {summaryLine && (
            <div style={{
              padding: '10px 14px',
              borderRadius: '8px',
              backgroundColor: isLedger ? 'rgba(34,197,94,0.06)' : 'rgba(59,130,246,0.06)',
              border: `1px solid ${isLedger ? 'rgba(34,197,94,0.15)' : 'rgba(59,130,246,0.15)'}`,
              marginBottom: '16px',
              fontSize: '12px',
              color: '#94a3b8',
            }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                <Lock style={{ width: '12px', height: '12px', color: isLedger ? '#4ade80' : '#60a5fa', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <div style={{ fontWeight: 600, color: '#e2e8f0', marginBottom: '2px' }}>
                    {isLedger ? 'Your Ledger will display:' : 'With Ledger, you would see:'}
                  </div>
                  <div>{summaryLine}</div>
                </div>
              </div>
            </div>
          )}

          {/* Simulated Ledger screen */}
          <LedgerScreenPreview fields={ledgerFields} />

          {/* Field breakdown table */}
          <div style={{ marginTop: '16px' }}>
            <div style={{ fontSize: '11px', color: '#475569', fontWeight: 600, marginBottom: '8px', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              EIP-712 Field Mapping
            </div>
            {ledgerFields.slice(1, -1).map((field, i) => (
              <div
                key={i}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '6px 0',
                  borderBottom: i < ledgerFields.length - 3 ? '1px solid #1e2130' : 'none',
                }}
              >
                <span style={{ fontSize: '12px', color: '#64748b' }}>{field.label}</span>
                <span style={{ fontSize: '12px', color: '#e2e8f0', fontWeight: 600, fontFamily: 'monospace' }}>
                  {field.value}
                </span>
              </div>
            ))}
          </div>

          {/* Info footer */}
          {!isLedger && (
            <div style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '8px',
              marginTop: '14px',
              padding: '10px 12px',
              borderRadius: '8px',
              backgroundColor: 'rgba(59,130,246,0.06)',
              border: '1px solid rgba(59,130,246,0.12)',
            }}>
              <Info style={{ width: '14px', height: '14px', color: '#60a5fa', flexShrink: 0, marginTop: '1px' }} />
              <div style={{ fontSize: '11px', color: '#94a3b8', lineHeight: '1.5' }}>
                Connect a Ledger hardware wallet to enable Clear Signing.
                Every order field is verified on your device before signing,
                protecting against phishing and UI manipulation attacks.
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export { useIsLedger };
