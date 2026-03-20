import { useState, useEffect } from 'react';
import { Shield, CheckCircle, AlertTriangle, ChevronDown, ChevronUp, ExternalLink, Lock, Fingerprint } from 'lucide-react';
import api from '../utils/api';

export default function OracleTrustBadge({ marketId, status }) {
  const [attestation, setAttestation] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!marketId) return;
    setLoading(true);
    api.get(`/oracle/attestation/${marketId}`)
      .then(res => setAttestation(res.data))
      .catch(() => setAttestation(null))
      .finally(() => setLoading(false));
  }, [marketId]);

  // Determine badge state
  const isCrossVerified = attestation?.price_agreement === true;
  const hasFlareFtso = attestation?.flare_ftso_price != null;
  const hasChainlink = attestation?.chainlink_price != null;
  const isDualOracle = hasChainlink && hasFlareFtso;

  // No attestation at all — show nothing or a minimal badge
  if (!attestation && !loading) {
    if (status === 'resolved' || status === 'pending_resolution') {
      return (
        <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#171923] border border-[#1e2130]">
          <Shield className="w-4 h-4 text-slate-500" />
          <span className="text-xs text-slate-500">Single-source oracle</span>
        </div>
      );
    }
    return null;
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#171923] border border-[#1e2130] animate-pulse">
        <Shield className="w-4 h-4 text-slate-600" />
        <span className="text-xs text-slate-600">Loading attestation...</span>
      </div>
    );
  }

  const badgeColor = isCrossVerified
    ? 'border-green-500/30 bg-green-500/[0.06]'
    : isDualOracle
    ? 'border-yellow-500/30 bg-yellow-500/[0.06]'
    : 'border-[#1e2130] bg-[#171923]';

  const badgeTextColor = isCrossVerified ? 'text-green-400' : isDualOracle ? 'text-yellow-400' : 'text-slate-400';
  const IconComponent = isCrossVerified ? CheckCircle : isDualOracle ? AlertTriangle : Shield;

  return (
    <div className={`rounded-xl border ${badgeColor} overflow-hidden transition-all duration-200`}>
      {/* Clickable badge header */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between px-4 py-3 hover:bg-white/[0.02] transition-colors"
      >
        <div className="flex items-center gap-2.5">
          <IconComponent className={`w-4.5 h-4.5 ${badgeTextColor}`} />
          <div className="text-left">
            <span className={`text-sm font-medium ${badgeTextColor}`}>
              {isCrossVerified
                ? 'Cross-Verified by Chainlink + Flare FTSO'
                : isDualOracle
                ? 'Dual Oracle - Price Divergence Detected'
                : 'Oracle Attestation Available'}
            </span>
            {isCrossVerified && (
              <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-green-500/10 text-green-400 border border-green-500/20">
                TEE ATTESTED
              </span>
            )}
          </div>
        </div>
        {expanded
          ? <ChevronUp className="w-4 h-4 text-slate-500" />
          : <ChevronDown className="w-4 h-4 text-slate-500" />
        }
      </button>

      {/* Expanded details */}
      {expanded && (
        <div className="px-4 pb-4 space-y-3 border-t border-white/5">
          {/* Oracle prices comparison */}
          <div className="grid grid-cols-2 gap-3 mt-3">
            {hasChainlink && (
              <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130]">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <div className="w-2 h-2 rounded-full bg-blue-500" />
                  <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Chainlink</span>
                  <span className="text-[10px] text-slate-600 ml-auto">Polygon</span>
                </div>
                <p className="text-lg font-semibold text-white">${attestation.chainlink_price?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                {attestation.chainlink_timestamp && (
                  <p className="text-[10px] text-slate-600 mt-1">{new Date(attestation.chainlink_timestamp).toLocaleString()}</p>
                )}
              </div>
            )}
            {hasFlareFtso && (
              <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130]">
                <div className="flex items-center gap-1.5 mb-1.5">
                  <div className="w-2 h-2 rounded-full bg-pink-500" />
                  <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">Flare FTSO</span>
                  <span className="text-[10px] text-slate-600 ml-auto">Flare</span>
                </div>
                <p className="text-lg font-semibold text-white">${attestation.flare_ftso_price?.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                {attestation.flare_ftso_timestamp && (
                  <p className="text-[10px] text-slate-600 mt-1">{new Date(attestation.flare_ftso_timestamp).toLocaleString()}</p>
                )}
              </div>
            )}
          </div>

          {/* Agreement meter */}
          {isDualOracle && (
            <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130]">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-slate-400">Price Agreement</span>
                <span className={`text-xs font-semibold ${isCrossVerified ? 'text-green-400' : 'text-yellow-400'}`}>
                  {attestation.tolerance_pct != null ? `${attestation.tolerance_pct.toFixed(4)}%` : 'N/A'} divergence
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1e2130] rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${isCrossVerified ? 'bg-green-500' : 'bg-yellow-500'}`}
                  style={{ width: `${Math.max(2, Math.min(100, 100 - (attestation.tolerance_pct || 0) * 50))}%` }}
                />
              </div>
              <div className="flex justify-between mt-1">
                <span className="text-[10px] text-slate-600">0%</span>
                <span className="text-[10px] text-slate-600">1% threshold</span>
              </div>
            </div>
          )}

          {/* TEE Attestation details */}
          <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130]">
            <div className="flex items-center gap-1.5 mb-2">
              <Lock className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-xs font-medium text-slate-400">TEE Attestation</span>
            </div>
            <div className="space-y-1.5">
              <div className="flex items-start gap-2">
                <Fingerprint className="w-3 h-3 text-slate-600 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-600 uppercase tracking-wider">Attestation Hash</p>
                  <p className="text-[11px] text-slate-400 font-mono break-all">{attestation.attestation_hash}</p>
                </div>
              </div>
              <div className="flex items-start gap-2">
                <Lock className="w-3 h-3 text-slate-600 mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-[10px] text-slate-600 uppercase tracking-wider">TEE Signature</p>
                  <p className="text-[11px] text-slate-400 font-mono break-all">{attestation.tee_signature}</p>
                </div>
              </div>
              {attestation.resolution && (
                <div className="flex items-center gap-2 mt-1 pt-1 border-t border-white/5">
                  <span className="text-[10px] text-slate-600 uppercase tracking-wider">Resolution:</span>
                  <span className={`text-xs font-semibold ${attestation.resolution === 'yes' ? 'text-green-400' : attestation.resolution === 'no' ? 'text-red-400' : 'text-slate-400'}`}>
                    {attestation.resolution.toUpperCase()}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Enclave info */}
          <div className="flex items-center justify-between text-[10px] text-slate-600 px-1">
            <span>Enclave: {attestation.enclave_id || 'oraclbet-tee-v1'}</span>
            <span>{attestation.timestamp ? new Date(attestation.timestamp).toLocaleString() : ''}</span>
          </div>
        </div>
      )}
    </div>
  );
}
