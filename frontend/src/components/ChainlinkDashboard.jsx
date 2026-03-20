import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, RefreshCw, CheckCircle, TrendingUp, TrendingDown, Activity, Shield, Zap, BarChart3, Clock } from 'lucide-react';
import api from '../utils/api';
import SEO from './SEO';

// Chainlink price feed addresses on Polygon
const CHAINLINK_FEEDS = [
  { asset: 'BTC', name: 'Bitcoin', feed: '0xc907E116054Ad103354f2D350FD2514433D57F6f', decimals: 8, icon: 'https://assets.coingecko.com/coins/images/1/small/bitcoin.png' },
  { asset: 'ETH', name: 'Ethereum', feed: '0xF9680D99D6C9589e2a93a78A04A279e509205945', decimals: 8, icon: 'https://assets.coingecko.com/coins/images/279/small/ethereum.png' },
  { asset: 'SOL', name: 'Solana', feed: '0x10C8264C0935b3B9870013e057f330Ff3e9C56dC', decimals: 8, icon: 'https://assets.coingecko.com/coins/images/4128/small/solana.png' },
  { asset: 'DOGE', name: 'Dogecoin', feed: '0xbaf9327b6564454F4a3364C33eFeEf032b4b4444', decimals: 8, icon: 'https://assets.coingecko.com/coins/images/5/small/dogecoin.png' },
  { asset: 'ADA', name: 'Cardano', feed: '0x882554df528115a743c4537828DA8D5B58e52544', decimals: 8, icon: 'https://assets.coingecko.com/coins/images/975/small/cardano.png' },
  { asset: 'AAPL', name: 'Apple', feed: '0x7E7B45b08F68EC69A99AAb12e42FcCB078e10094', decimals: 8, icon: 'https://logo.clearbit.com/apple.com' },
  { asset: 'GOOGL', name: 'Alphabet', feed: '0x1b32682C033b2DD7EFdC615FA82d353e254F39b5', decimals: 8, icon: 'https://logo.clearbit.com/abc.xyz' },
];

function formatPrice(price, asset) {
  if (!price) return '--';
  const isCrypto = ['BTC', 'ETH', 'SOL', 'DOGE', 'ADA'].includes(asset);
  if (price >= 1000) return `$${price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 1) return `$${price.toFixed(2)}`;
  return `$${price.toFixed(6)}`;
}

function timeAgo(seconds) {
  if (!seconds) return 'N/A';
  const mins = Math.floor(seconds / 60);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export default function ChainlinkDashboard() {
  const [prices, setPrices] = useState({});
  const [stats, setStats] = useState(null);
  const [history, setHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdate, setLastUpdate] = useState(null);

  const fetchData = useCallback(async (showRefresh = false) => {
    if (showRefresh) setRefreshing(true);
    try {
      const [pricesRes, statsRes, historyRes] = await Promise.all([
        api.get('/chainlink/prices'),
        api.get('/chainlink/stats'),
        api.get('/chainlink/resolution-history'),
      ]);
      setPrices(pricesRes.data || {});
      setStats(statsRes.data || {});
      setHistory(historyRes.data || []);
      setLastUpdate(new Date());
    } catch (err) {
      console.error('Chainlink data fetch error:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(() => fetchData(), 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) {
    return (
      <div style={{ minHeight: '80vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <RefreshCw style={{ width: '32px', height: '32px', color: '#3b82f6' }} className="animate-spin" />
          <p style={{ color: '#94a3b8', marginTop: '12px', fontSize: '14px' }}>Loading Chainlink data...</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', padding: '32px 24px' }}>
      <SEO
        title="Chainlink Oracle Dashboard | OraclBet"
        description="Live Chainlink price feeds, oracle resolution stats, and on-chain verification for OraclBet prediction markets."
      />

      {/* Hero Header */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(55,91,210,0.15) 0%, rgba(37,99,235,0.08) 50%, rgba(16,185,129,0.08) 100%)',
        borderRadius: '20px',
        padding: '40px 32px',
        marginBottom: '32px',
        border: '1px solid rgba(37,99,235,0.15)',
        position: 'relative',
        overflow: 'hidden',
      }}>
        {/* Background decoration */}
        <div style={{
          position: 'absolute',
          top: '-50px',
          right: '-50px',
          width: '200px',
          height: '200px',
          background: 'radial-gradient(circle, rgba(37,99,235,0.1) 0%, transparent 70%)',
          borderRadius: '50%',
        }} />

        <div style={{ position: 'relative', zIndex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '12px', flexWrap: 'wrap' }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}>
              {/* Chainlink logo SVG */}
              <svg width="36" height="36" viewBox="0 0 37 40" fill="none">
                <path d="M18.5 0L0 10V30L18.5 40L37 30V10L18.5 0ZM18.5 4.08L32.92 12.04V27.96L18.5 35.92L4.08 27.96V12.04L18.5 4.08Z" fill="#375BD2"/>
                <path d="M18.5 8.16L8.16 14.08V25.92L18.5 31.84L28.84 25.92V14.08L18.5 8.16Z" fill="#375BD2"/>
              </svg>
              <h1 style={{ fontSize: '28px', fontWeight: 800, color: '#fff', margin: 0 }}>
                Powered by Chainlink
              </h1>
            </div>
            <button
              onClick={() => fetchData(true)}
              disabled={refreshing}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 14px',
                fontSize: '12px',
                fontWeight: 600,
                color: '#94a3b8',
                backgroundColor: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                cursor: refreshing ? 'not-allowed' : 'pointer',
              }}
            >
              <RefreshCw style={{ width: '12px', height: '12px' }} className={refreshing ? 'animate-spin' : ''} />
              {refreshing ? 'Updating...' : 'Refresh'}
            </button>
          </div>
          <p style={{ fontSize: '15px', color: '#94a3b8', maxWidth: '700px', lineHeight: 1.6, margin: 0 }}>
            OraclBet uses Chainlink's decentralized oracle network to provide tamper-proof price feeds and
            resolve prediction markets transparently. All data is verified on-chain on Polygon.
          </p>
          {lastUpdate && (
            <p style={{ fontSize: '11px', color: '#64748b', marginTop: '12px', margin: '12px 0 0 0' }}>
              Last updated: {lastUpdate.toLocaleTimeString()}
            </p>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px', marginBottom: '32px' }}>
        {[
          {
            label: 'Active Price Feeds',
            value: '7',
            icon: <Activity style={{ width: '20px', height: '20px' }} />,
            color: '#3b82f6',
            bgColor: 'rgba(59,130,246,0.1)',
          },
          {
            label: 'Markets Resolved',
            value: stats?.totalResolved?.toLocaleString() || '0',
            icon: <CheckCircle style={{ width: '20px', height: '20px' }} />,
            color: '#22c55e',
            bgColor: 'rgba(34,197,94,0.1)',
          },
          {
            label: 'Chainlink Resolutions',
            value: stats?.chainlinkResolved?.toLocaleString() || '0',
            icon: <Shield style={{ width: '20px', height: '20px' }} />,
            color: '#375BD2',
            bgColor: 'rgba(55,91,210,0.1)',
          },
          {
            label: 'Resolution Rate',
            value: stats?.totalResolved > 0
              ? `${Math.round((stats.chainlinkResolved / stats.totalResolved) * 100)}%`
              : '0%',
            icon: <Zap style={{ width: '20px', height: '20px' }} />,
            color: '#f59e0b',
            bgColor: 'rgba(245,158,11,0.1)',
          },
        ].map((stat, i) => (
          <div
            key={i}
            style={{
              backgroundColor: '#141622',
              border: '1px solid #1e2130',
              borderRadius: '14px',
              padding: '20px',
              transition: 'border-color 0.15s',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
              <span style={{ fontSize: '12px', color: '#94a3b8', fontWeight: 500 }}>{stat.label}</span>
              <div style={{
                width: '32px',
                height: '32px',
                borderRadius: '8px',
                backgroundColor: stat.bgColor,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: stat.color,
              }}>
                {stat.icon}
              </div>
            </div>
            <p style={{ fontSize: '28px', fontWeight: 800, color: '#fff', margin: 0 }}>{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Live Price Feeds */}
      <div style={{ marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <Activity style={{ width: '18px', height: '18px', color: '#3b82f6' }} />
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Live Price Feeds</h2>
          <div style={{
            width: '8px',
            height: '8px',
            borderRadius: '50%',
            backgroundColor: '#22c55e',
            animation: 'pulse 2s ease-in-out infinite',
          }} />
          <style>{`@keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }`}</style>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '14px' }}>
          {CHAINLINK_FEEDS.map(feed => {
            const data = prices[feed.asset] || {};
            const isStale = data.isStale;
            const age = data.updatedAt ? Math.floor(Date.now() / 1000 - data.updatedAt) : null;

            return (
              <div
                key={feed.asset}
                style={{
                  backgroundColor: '#141622',
                  border: isStale ? '1px solid rgba(245,158,11,0.3)' : '1px solid #1e2130',
                  borderRadius: '14px',
                  padding: '20px',
                  transition: 'all 0.2s',
                  cursor: 'default',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#375BD2';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = isStale ? 'rgba(245,158,11,0.3)' : '#1e2130';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <img
                      src={feed.icon}
                      alt={feed.name}
                      style={{ width: '28px', height: '28px', borderRadius: '50%' }}
                      onError={(e) => {
                        e.target.style.display = 'none';
                      }}
                    />
                    <div>
                      <p style={{ fontSize: '14px', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>{feed.asset}/USD</p>
                      <p style={{ fontSize: '11px', color: '#64748b', margin: 0 }}>{feed.name}</p>
                    </div>
                  </div>
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    backgroundColor: isStale ? 'rgba(245,158,11,0.1)' : 'rgba(34,197,94,0.1)',
                    fontSize: '10px',
                    fontWeight: 600,
                    color: isStale ? '#f59e0b' : '#22c55e',
                  }}>
                    <div style={{
                      width: '5px',
                      height: '5px',
                      borderRadius: '50%',
                      backgroundColor: isStale ? '#f59e0b' : '#22c55e',
                    }} />
                    {isStale ? 'Stale' : 'Live'}
                  </div>
                </div>

                <p style={{ fontSize: '24px', fontWeight: 800, color: '#fff', margin: '0 0 8px 0' }}>
                  {formatPrice(data.price, feed.asset)}
                </p>

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: '11px', color: '#64748b' }}>
                    Updated {timeAgo(age)}
                  </span>
                  <a
                    href={`https://polygonscan.com/address/${feed.feed}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      color: '#375BD2',
                      textDecoration: 'none',
                    }}
                  >
                    <Shield style={{ width: '11px', height: '11px' }} />
                    Verified
                    <ExternalLink style={{ width: '10px', height: '10px' }} />
                  </a>
                </div>

                {data.roundId && (
                  <div style={{
                    marginTop: '10px',
                    padding: '6px 10px',
                    backgroundColor: '#0f1116',
                    borderRadius: '6px',
                    fontSize: '10px',
                    fontFamily: 'monospace',
                    color: '#64748b',
                    wordBreak: 'break-all',
                  }}>
                    Round: {data.roundId}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Resolution History */}
      <div style={{ marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
          <BarChart3 style={{ width: '18px', height: '18px', color: '#22c55e' }} />
          <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#e2e8f0', margin: 0 }}>Recent Chainlink Resolutions</h2>
        </div>

        {history.length === 0 ? (
          <div style={{
            backgroundColor: '#141622',
            border: '1px solid #1e2130',
            borderRadius: '14px',
            padding: '40px',
            textAlign: 'center',
          }}>
            <Clock style={{ width: '32px', height: '32px', color: '#64748b', margin: '0 auto 12px' }} />
            <p style={{ fontSize: '14px', color: '#94a3b8' }}>No Chainlink resolutions yet. Markets are being resolved automatically.</p>
          </div>
        ) : (
          <div style={{
            backgroundColor: '#141622',
            border: '1px solid #1e2130',
            borderRadius: '14px',
            overflow: 'hidden',
          }}>
            {/* Table header */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '2fr 1fr 1fr 1fr 120px',
              padding: '12px 20px',
              borderBottom: '1px solid #1e2130',
              gap: '12px',
            }}>
              {['Market', 'Outcome', 'Source', 'Value', 'Verified'].map(h => (
                <span key={h} style={{ fontSize: '11px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                  {h}
                </span>
              ))}
            </div>

            {/* Rows */}
            {history.map((item, i) => (
              <div
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 1fr 1fr 1fr 120px',
                  padding: '14px 20px',
                  borderBottom: i < history.length - 1 ? '1px solid #1e2130' : 'none',
                  gap: '12px',
                  alignItems: 'center',
                  transition: 'background-color 0.1s',
                }}
                onMouseEnter={(e) => e.currentTarget.style.backgroundColor = 'rgba(255,255,255,0.02)'}
                onMouseLeave={(e) => e.currentTarget.style.backgroundColor = 'transparent'}
              >
                <div>
                  <Link
                    to={`/market/${item.slug}`}
                    style={{ fontSize: '13px', color: '#e2e8f0', textDecoration: 'none', fontWeight: 500 }}
                  >
                    {item.title?.length > 50 ? item.title.slice(0, 50) + '...' : item.title}
                  </Link>
                  <p style={{ fontSize: '11px', color: '#64748b', margin: '2px 0 0 0' }}>{item.category}</p>
                </div>

                <span style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: item.resolved_outcome === 'yes' ? '#22c55e' : item.resolved_outcome === 'no' ? '#f87171' : '#f59e0b',
                  textTransform: 'uppercase',
                }}>
                  {item.resolved_outcome || 'N/A'}
                </span>

                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <svg width="12" height="12" viewBox="0 0 37 40" fill="none">
                    <path d="M18.5 0L0 10V30L18.5 40L37 30V10L18.5 0ZM18.5 4.08L32.92 12.04V27.96L18.5 35.92L4.08 27.96V12.04L18.5 4.08Z" fill="#375BD2"/>
                    <path d="M18.5 8.16L8.16 14.08V25.92L18.5 31.84L28.84 25.92V14.08L18.5 8.16Z" fill="#375BD2"/>
                  </svg>
                  <span style={{ fontSize: '12px', color: '#375BD2', fontWeight: 500 }}>Chainlink</span>
                </div>

                <span style={{ fontSize: '12px', color: '#94a3b8', fontFamily: 'monospace' }}>
                  {item.oracle_value ? formatPrice(parseFloat(item.oracle_value), '') : '--'}
                </span>

                <a
                  href={`https://polygonscan.com/address/${item.feed_address || ''}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    backgroundColor: 'rgba(55,91,210,0.08)',
                    border: '1px solid rgba(55,91,210,0.2)',
                    borderRadius: '6px',
                    fontSize: '11px',
                    color: '#375BD2',
                    textDecoration: 'none',
                    fontWeight: 500,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <CheckCircle style={{ width: '11px', height: '11px' }} />
                  On-chain
                  <ExternalLink style={{ width: '10px', height: '10px' }} />
                </a>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Architecture diagram */}
      <div style={{
        backgroundColor: '#141622',
        border: '1px solid #1e2130',
        borderRadius: '14px',
        padding: '32px',
        marginBottom: '32px',
      }}>
        <h2 style={{ fontSize: '18px', fontWeight: 700, color: '#e2e8f0', marginBottom: '24px' }}>Oracle Architecture</h2>

        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: '16px',
        }}>
          {[
            {
              title: 'Chainlink Price Feeds',
              desc: 'On-chain oracle data from decentralized node operators',
              priority: 'Priority 0',
              color: '#375BD2',
            },
            {
              title: 'CoinGecko + CMC',
              desc: 'Market aggregator APIs for crypto price validation',
              priority: 'Priority 1',
              color: '#22c55e',
            },
            {
              title: 'Yahoo Finance',
              desc: 'Stock prices and economic indicators',
              priority: 'Priority 1',
              color: '#8b5cf6',
            },
            {
              title: 'FRED API',
              desc: 'Federal Reserve economic data (CPI, GDP, rates)',
              priority: 'Priority 1',
              color: '#f59e0b',
            },
            {
              title: 'ESPN + Odds API',
              desc: 'Sports scores and event results',
              priority: 'Priority 1',
              color: '#ef4444',
            },
            {
              title: 'GNews + Wikipedia',
              desc: 'News evidence for politics, science, and entertainment',
              priority: 'Priority 2',
              color: '#06b6d4',
            },
          ].map((source, i) => (
            <div
              key={i}
              style={{
                padding: '16px',
                backgroundColor: '#0f1116',
                border: '1px solid #1e2130',
                borderRadius: '10px',
                borderLeft: `3px solid ${source.color}`,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                <span style={{ fontSize: '13px', fontWeight: 600, color: '#e2e8f0' }}>{source.title}</span>
                <span style={{
                  fontSize: '10px',
                  fontWeight: 600,
                  color: source.color,
                  backgroundColor: `${source.color}15`,
                  padding: '2px 6px',
                  borderRadius: '4px',
                }}>
                  {source.priority}
                </span>
              </div>
              <p style={{ fontSize: '11px', color: '#64748b', lineHeight: 1.4, margin: 0 }}>{source.desc}</p>
            </div>
          ))}
        </div>

        <div style={{
          marginTop: '20px',
          padding: '14px',
          backgroundColor: 'rgba(55,91,210,0.06)',
          border: '1px solid rgba(55,91,210,0.12)',
          borderRadius: '10px',
        }}>
          <p style={{ fontSize: '12px', color: '#94a3b8', lineHeight: 1.6, margin: 0 }}>
            Chainlink price feeds are the <strong style={{ color: '#375BD2' }}>primary (Priority 0)</strong> oracle source.
            Markets are automatically resolved every 5 minutes by the Oracle Cron. Multi-source consensus
            ensures accuracy, with a dispute window before finalization.
          </p>
        </div>
      </div>

      {/* Chainlink integrations summary */}
      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
        gap: '16px',
        marginBottom: '32px',
      }}>
        <div style={{
          backgroundColor: '#141622',
          border: '1px solid #1e2130',
          borderRadius: '14px',
          padding: '24px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <Activity style={{ width: '18px', height: '18px', color: '#375BD2' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>Chainlink Price Feeds</h3>
          </div>
          <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.6, marginBottom: '12px' }}>
            7 live price feeds for crypto (BTC, ETH, SOL, DOGE, ADA) and equities (AAPL, GOOGL).
            Used as the primary oracle source for automatic market resolution.
          </p>
          <a
            href="https://data.chain.link/polygon/mainnet"
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: '12px', color: '#375BD2', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
          >
            View on Chainlink Data Feeds <ExternalLink style={{ width: '11px', height: '11px' }} />
          </a>
        </div>

        <div style={{
          backgroundColor: '#141622',
          border: '1px solid #1e2130',
          borderRadius: '14px',
          padding: '24px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <Zap style={{ width: '18px', height: '18px', color: '#22c55e' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>Chainlink CCIP</h3>
          </div>
          <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.6, marginBottom: '12px' }}>
            Cross-Chain Interoperability Protocol enables secure USDC deposits from Ethereum, Arbitrum,
            and Base to Polygon. Transfers are verified by the Chainlink DON.
          </p>
          <Link
            to="/wallet"
            style={{ fontSize: '12px', color: '#375BD2', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
          >
            Try Cross-Chain Deposit <ExternalLink style={{ width: '11px', height: '11px' }} />
          </Link>
        </div>

        <div style={{
          backgroundColor: '#141622',
          border: '1px solid #1e2130',
          borderRadius: '14px',
          padding: '24px',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px' }}>
            <Shield style={{ width: '18px', height: '18px', color: '#8b5cf6' }} />
            <h3 style={{ fontSize: '15px', fontWeight: 600, color: '#e2e8f0', margin: 0 }}>Chainlink VRF</h3>
          </div>
          <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: 1.6, marginBottom: '12px' }}>
            Verifiable Random Function provides provably fair randomness for selecting featured markets.
            Every featured selection is backed by on-chain verifiable randomness.
          </p>
          <a
            href="https://vrf.chain.link/"
            target="_blank"
            rel="noopener noreferrer"
            style={{ fontSize: '12px', color: '#375BD2', display: 'inline-flex', alignItems: 'center', gap: '4px', textDecoration: 'none' }}
          >
            Learn about Chainlink VRF <ExternalLink style={{ width: '11px', height: '11px' }} />
          </a>
        </div>
      </div>

      {/* Footer badge */}
      <div style={{
        textAlign: 'center',
        padding: '24px',
        borderTop: '1px solid #1e2130',
      }}>
        <a
          href="https://chain.link"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '8px',
            padding: '10px 20px',
            backgroundColor: 'rgba(55,91,210,0.08)',
            border: '1px solid rgba(55,91,210,0.2)',
            borderRadius: '10px',
            textDecoration: 'none',
            transition: 'all 0.15s',
          }}
        >
          <svg width="20" height="22" viewBox="0 0 37 40" fill="none">
            <path d="M18.5 0L0 10V30L18.5 40L37 30V10L18.5 0ZM18.5 4.08L32.92 12.04V27.96L18.5 35.92L4.08 27.96V12.04L18.5 4.08Z" fill="#375BD2"/>
            <path d="M18.5 8.16L8.16 14.08V25.92L18.5 31.84L28.84 25.92V14.08L18.5 8.16Z" fill="#375BD2"/>
          </svg>
          <span style={{ fontSize: '13px', fontWeight: 600, color: '#375BD2' }}>
            Powered by Chainlink
          </span>
          <ExternalLink style={{ width: '12px', height: '12px', color: '#375BD2' }} />
        </a>
      </div>
    </div>
  );
}
