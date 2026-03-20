/**
 * ClearSigning — Documentation page explaining Ledger Clear Signing
 * for OraclBet EIP-712 prediction market orders.
 *
 * Covers: what it is, why it matters, MiCA compliance, Ledger screen mockup.
 */

import { useTranslation } from 'react-i18next';
import { Shield, Check, Lock, Eye, AlertTriangle, Monitor, ExternalLink, FileText, Scale } from 'lucide-react';
import { Helmet } from 'react-helmet-async';
import LedgerClearSign from '../components/LedgerClearSign';

const EXAMPLE_ORDER = {
  side: 'yes',
  amount: 10,
  shares: 18.18,
  price: 0.55,
  marketTitle: 'Will BTC hit $100K by June 2026?',
  tokenId: '4821',
  expiration: Math.floor(Date.now() / 1000) + 3600,
  maker: '0x1234...5678',
};

const FIELD_MAPPINGS = [
  { field: 'maker', label: 'Your wallet', desc: 'Your Ethereum address, verified on device' },
  { field: 'tokenId', label: 'Market ID', desc: 'ERC-1155 token ID mapping to the specific prediction market outcome' },
  { field: 'makerAmount', label: 'Amount (USDC)', desc: 'Exact USDC commitment, formatted with 6 decimal precision' },
  { field: 'takerAmount', label: 'Shares to receive', desc: 'Number of outcome shares you will receive if the order fills' },
  { field: 'side', label: 'Side', desc: 'BUY or SELL — clearly displayed as text, not a raw uint8' },
  { field: 'expiration', label: 'Expires', desc: 'Unix timestamp converted to human-readable date on the Ledger screen' },
];

export default function ClearSigning() {
  const { t } = useTranslation();

  return (
    <>
      <Helmet>
        <title>Clear Signing - OraclBet</title>
        <meta name="description" content="Ledger Clear Signing for OraclBet EIP-712 prediction market orders. See exactly what you sign on your hardware wallet." />
      </Helmet>

      <div style={{
        maxWidth: '800px',
        margin: '0 auto',
        padding: '40px 24px 80px',
        color: '#e2e8f0',
      }}>

        {/* Hero section */}
        <div style={{ textAlign: 'center', marginBottom: '56px' }}>
          <div style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '64px',
            height: '64px',
            borderRadius: '16px',
            backgroundColor: 'rgba(34,197,94,0.1)',
            border: '1px solid rgba(34,197,94,0.2)',
            marginBottom: '20px',
          }}>
            <Shield style={{ width: '32px', height: '32px', color: '#4ade80' }} />
          </div>
          <h1 style={{
            fontSize: '36px',
            fontWeight: 800,
            color: '#fff',
            marginBottom: '12px',
            lineHeight: '1.2',
          }}>
            Ledger Clear Signing
          </h1>
          <p style={{
            fontSize: '18px',
            color: '#94a3b8',
            lineHeight: '1.6',
            maxWidth: '560px',
            margin: '0 auto',
          }}>
            See exactly what you are signing on your Ledger hardware wallet.
            No blind signing. No hidden parameters. Full transparency for every prediction market order.
          </p>
        </div>

        {/* What is Clear Signing */}
        <Section icon={<Eye style={{ width: '20px', height: '20px', color: '#60a5fa' }} />} title="What is Clear Signing?">
          <p style={pStyle}>
            Clear Signing transforms the raw hexadecimal data of an EIP-712 typed message into
            human-readable information displayed directly on your Ledger hardware device.
          </p>
          <p style={pStyle}>
            Without Clear Signing, your Ledger shows a cryptographic hash — a meaningless string of characters
            that you must blindly trust. With Clear Signing, you see the actual order details:
            the market you are trading, the amount in USDC, the shares you will receive, and when the order expires.
          </p>
          <div style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '16px',
            marginTop: '24px',
          }}>
            <ComparisonCard
              title="Without Clear Signing"
              bad
              items={[
                'Raw hex hash displayed',
                'No idea what you are signing',
                'Vulnerable to UI spoofing',
                'Blind trust in the dApp',
              ]}
            />
            <ComparisonCard
              title="With Clear Signing"
              items={[
                'Human-readable field labels',
                'USDC amounts with decimals',
                'BUY/SELL clearly shown',
                'Expiration as a date/time',
              ]}
            />
          </div>
        </Section>

        {/* Why it matters */}
        <Section icon={<AlertTriangle style={{ width: '20px', height: '20px', color: '#f59e0b' }} />} title="Why It Matters for Prediction Markets">
          <p style={pStyle}>
            Prediction market orders involve real financial commitments. When you sign an order on OraclBet,
            you are committing USDC in exchange for outcome shares that may or may not pay out.
            The stakes demand absolute clarity about what you are authorizing.
          </p>
          <div style={{
            backgroundColor: '#191b22',
            border: '1px solid #2a2d3a',
            borderRadius: '10px',
            padding: '20px',
            marginTop: '20px',
          }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, color: '#f59e0b', marginBottom: '12px' }}>
              Attack vectors Clear Signing prevents:
            </h4>
            <ul style={{ margin: 0, padding: '0 0 0 20px', color: '#94a3b8', fontSize: '14px', lineHeight: '2' }}>
              <li><strong style={{ color: '#e2e8f0' }}>UI spoofing:</strong> Malicious frontend showing wrong amounts</li>
              <li><strong style={{ color: '#e2e8f0' }}>Address substitution:</strong> Swapping the maker/taker addresses</li>
              <li><strong style={{ color: '#e2e8f0' }}>Token ID manipulation:</strong> Signing for the wrong market outcome</li>
              <li><strong style={{ color: '#e2e8f0' }}>Amount inflation:</strong> Committing more USDC than intended</li>
              <li><strong style={{ color: '#e2e8f0' }}>Expiration tricks:</strong> Orders that never expire, exposing you indefinitely</li>
            </ul>
          </div>
        </Section>

        {/* Live preview */}
        <Section icon={<Monitor style={{ width: '20px', height: '20px', color: '#4ade80' }} />} title="Ledger Display Preview">
          <p style={pStyle}>
            Below is an interactive simulation of what your Ledger Nano will display when signing
            an OraclBet order. Click the arrows to navigate between screens, just like on the real device.
          </p>
          <div style={{
            padding: '32px 20px',
            backgroundColor: '#191b22',
            borderRadius: '12px',
            border: '1px solid #2a2d3a',
            marginTop: '20px',
          }}>
            <LedgerClearSign orderPreview={EXAMPLE_ORDER} />
          </div>
        </Section>

        {/* Field mapping table */}
        <Section icon={<FileText style={{ width: '20px', height: '20px', color: '#a78bfa' }} />} title="EIP-712 Field Mapping">
          <p style={pStyle}>
            OraclBet's Clear Signing manifest maps every EIP-712 order field to a human-readable
            label with appropriate formatting. Here is the complete field mapping:
          </p>
          <div style={{
            backgroundColor: '#191b22',
            border: '1px solid #2a2d3a',
            borderRadius: '10px',
            overflow: 'hidden',
            marginTop: '20px',
          }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid #2a2d3a' }}>
                  <th style={thStyle}>EIP-712 Field</th>
                  <th style={thStyle}>Ledger Label</th>
                  <th style={thStyle}>Description</th>
                </tr>
              </thead>
              <tbody>
                {FIELD_MAPPINGS.map((row, i) => (
                  <tr key={i} style={{ borderBottom: i < FIELD_MAPPINGS.length - 1 ? '1px solid #1e2130' : 'none' }}>
                    <td style={{ ...tdStyle, fontFamily: 'monospace', color: '#a78bfa' }}>{row.field}</td>
                    <td style={{ ...tdStyle, fontWeight: 600, color: '#e2e8f0' }}>{row.label}</td>
                    <td style={{ ...tdStyle, color: '#94a3b8' }}>{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>

        {/* MiCA Compliance */}
        <Section icon={<Scale style={{ width: '20px', height: '20px', color: '#60a5fa' }} />} title="MiCA Article 66 Compliance">
          <p style={pStyle}>
            The Markets in Crypto-Assets Regulation (MiCA) Article 66 requires crypto-asset service providers
            to ensure clients receive adequate information before entering into transactions. Clear Signing
            directly implements this requirement at the hardware level.
          </p>
          <div style={{
            backgroundColor: 'rgba(59,130,246,0.06)',
            border: '1px solid rgba(59,130,246,0.15)',
            borderRadius: '10px',
            padding: '20px',
            marginTop: '20px',
          }}>
            <h4 style={{ fontSize: '14px', fontWeight: 700, color: '#60a5fa', marginBottom: '12px' }}>
              How Clear Signing satisfies MiCA requirements:
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {[
                'Informed consent: User verifies all order parameters on a trusted device before signing',
                'Transparency: No hidden fields — every EIP-712 parameter is displayed with a clear label',
                'Non-repudiation: The hardware-signed message proves the user reviewed the exact terms',
                'Tamper resistance: Even if the web UI is compromised, the Ledger shows the real data',
              ].map((item, i) => (
                <div key={i} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <Check style={{ width: '16px', height: '16px', color: '#4ade80', flexShrink: 0, marginTop: '2px' }} />
                  <span style={{ fontSize: '13px', color: '#94a3b8', lineHeight: '1.5' }}>{item}</span>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* Technical implementation */}
        <Section icon={<Lock style={{ width: '20px', height: '20px', color: '#f472b6' }} />} title="Technical Implementation">
          <p style={pStyle}>
            OraclBet implements Clear Signing through a combination of an EIP-712 manifest and
            frontend integration with the Ledger ecosystem.
          </p>

          <div style={{
            backgroundColor: '#191b22',
            border: '1px solid #2a2d3a',
            borderRadius: '10px',
            padding: '20px',
            marginTop: '20px',
          }}>
            <h4 style={{ fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '16px' }}>
              Architecture
            </h4>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {[
                { step: '1', title: 'EIP-712 Manifest', desc: 'JSON file at /eip712-manifest.json defines field labels, formatting rules, and type mappings for the Order struct.' },
                { step: '2', title: 'Domain Separator', desc: 'Contract uses EIP712("OraclBetExchange", "1") — matches the manifest exactly. Chain ID 137 (Polygon).' },
                { step: '3', title: 'Ledger Detection', desc: 'Frontend detects Ledger via wagmi connector type. Shows Clear Signing badge and order preview.' },
                { step: '4', title: 'Signing Flow', desc: 'wagmi\'s signTypedDataAsync sends EIP-712 data. Ledger parses the manifest and displays human-readable fields.' },
                { step: '5', title: 'On-Chain Verification', desc: 'OraclBetExchange.sol recovers the signer via ECDSA.recover against the same EIP-712 domain.' },
              ].map((item, i) => (
                <div key={i} style={{ display: 'flex', gap: '12px' }}>
                  <div style={{
                    width: '24px',
                    height: '24px',
                    borderRadius: '50%',
                    backgroundColor: 'rgba(244,114,182,0.15)',
                    color: '#f472b6',
                    fontSize: '12px',
                    fontWeight: 700,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}>
                    {item.step}
                  </div>
                  <div>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#e2e8f0', marginBottom: '2px' }}>{item.title}</div>
                    <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.5' }}>{item.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Code snippet — EIP-712 Domain */}
          <div style={{
            backgroundColor: '#0d0f14',
            border: '1px solid #2a2d3a',
            borderRadius: '10px',
            padding: '20px',
            marginTop: '16px',
            fontFamily: 'monospace',
            fontSize: '12px',
            lineHeight: '1.7',
            color: '#94a3b8',
            overflowX: 'auto',
          }}>
            <div style={{ color: '#475569', marginBottom: '4px' }}>// Smart contract constructor (Solidity)</div>
            <div><span style={{ color: '#a78bfa' }}>EIP712</span>(<span style={{ color: '#4ade80' }}>"OraclBetExchange"</span>, <span style={{ color: '#4ade80' }}>"1"</span>)</div>
            <br />
            <div style={{ color: '#475569' }}>// Frontend domain (JavaScript)</div>
            <div><span style={{ color: '#60a5fa' }}>{'{'}</span></div>
            <div>  name: <span style={{ color: '#4ade80' }}>'OraclBetExchange'</span>,</div>
            <div>  version: <span style={{ color: '#4ade80' }}>'1'</span>,</div>
            <div>  chainId: <span style={{ color: '#f59e0b' }}>137</span>,</div>
            <div>  verifyingContract: <span style={{ color: '#4ade80' }}>'0xa19d...4447'</span></div>
            <div><span style={{ color: '#60a5fa' }}>{'}'}</span></div>
          </div>
        </Section>

        {/* How to use */}
        <Section icon={<Check style={{ width: '20px', height: '20px', color: '#22c55e' }} />} title="How to Use">
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
            gap: '16px',
            marginTop: '8px',
          }}>
            {[
              { step: '1', title: 'Connect Ledger', desc: 'Open Ledger Live or connect via WalletConnect. Ensure the Ethereum app is open on your device.' },
              { step: '2', title: 'Place an Order', desc: 'Switch to On-Chain mode in the trade panel. Select your market, side, and amount.' },
              { step: '3', title: 'Verify on Device', desc: 'Your Ledger displays each order field. Scroll through to verify the market, amount, and expiration.' },
              { step: '4', title: 'Approve', desc: 'Hold both buttons on your Ledger to approve the signature. The signed order is relayed to the OraclBet exchange.' },
            ].map((item, i) => (
              <div key={i} style={{
                backgroundColor: '#191b22',
                border: '1px solid #2a2d3a',
                borderRadius: '10px',
                padding: '20px',
                textAlign: 'center',
              }}>
                <div style={{
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  backgroundColor: 'rgba(34,197,94,0.1)',
                  border: '1px solid rgba(34,197,94,0.2)',
                  color: '#4ade80',
                  fontSize: '16px',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 12px',
                }}>
                  {item.step}
                </div>
                <div style={{ fontSize: '14px', fontWeight: 700, color: '#e2e8f0', marginBottom: '6px' }}>{item.title}</div>
                <div style={{ fontSize: '12px', color: '#94a3b8', lineHeight: '1.5' }}>{item.desc}</div>
              </div>
            ))}
          </div>
        </Section>

        {/* Links */}
        <div style={{
          marginTop: '48px',
          padding: '20px',
          backgroundColor: '#191b22',
          border: '1px solid #2a2d3a',
          borderRadius: '10px',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '16px',
          justifyContent: 'center',
        }}>
          <ExtLink href="https://developers.ledger.com/docs/clear-signing/eip712" label="Ledger Clear Signing Docs" />
          <ExtLink href="https://eips.ethereum.org/EIPS/eip-712" label="EIP-712 Standard" />
          <ExtLink href="https://polygonscan.com/address/0xa19d071a2e200909A09B5533f3AD195C8C804447" label="Exchange Contract" />
          <ExtLink href="/eip712-manifest.json" label="EIP-712 Manifest JSON" />
        </div>
      </div>
    </>
  );
}

// ── Helper components ──

function Section({ icon, title, children }) {
  return (
    <section style={{ marginBottom: '48px' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
        {icon}
        <h2 style={{ fontSize: '22px', fontWeight: 800, color: '#fff', margin: 0 }}>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function ComparisonCard({ title, items, bad }) {
  return (
    <div style={{
      backgroundColor: bad ? 'rgba(239,68,68,0.04)' : 'rgba(34,197,94,0.04)',
      border: `1px solid ${bad ? 'rgba(239,68,68,0.15)' : 'rgba(34,197,94,0.15)'}`,
      borderRadius: '10px',
      padding: '16px',
    }}>
      <div style={{
        fontSize: '13px',
        fontWeight: 700,
        color: bad ? '#f87171' : '#4ade80',
        marginBottom: '10px',
      }}>
        {bad ? '\u2717' : '\u2713'} {title}
      </div>
      <ul style={{ margin: 0, padding: '0 0 0 16px', fontSize: '12px', lineHeight: '2', color: '#94a3b8' }}>
        {items.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  );
}

function ExtLink({ href, label }) {
  return (
    <a
      href={href}
      target={href.startsWith('/') ? undefined : '_blank'}
      rel={href.startsWith('/') ? undefined : 'noopener noreferrer'}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '6px',
        padding: '8px 14px',
        borderRadius: '8px',
        backgroundColor: '#0f1116',
        border: '1px solid #2a2d3a',
        color: '#60a5fa',
        fontSize: '12px',
        fontWeight: 600,
        textDecoration: 'none',
        transition: 'border-color 0.15s',
      }}
    >
      <ExternalLink style={{ width: '12px', height: '12px' }} />
      {label}
    </a>
  );
}

const pStyle = {
  fontSize: '15px',
  color: '#94a3b8',
  lineHeight: '1.7',
  margin: '0 0 12px',
};

const thStyle = {
  textAlign: 'left',
  padding: '12px 16px',
  fontSize: '11px',
  fontWeight: 700,
  color: '#475569',
  textTransform: 'uppercase',
  letterSpacing: '0.5px',
};

const tdStyle = {
  padding: '10px 16px',
  fontSize: '13px',
};
