import { useState, useEffect } from 'react';
import { Shield, ExternalLink, ChevronDown, ChevronUp, CheckCircle, XCircle, Database, Clock, Hash, Layers } from 'lucide-react';
import api from '../utils/api';

const STORAGE_LABELS = {
  '0g_storage': { label: '0G Storage', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  '0g_chain': { label: '0G Chain', color: 'text-emerald-400', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  'ipfs+0g_chain': { label: 'IPFS + 0G', color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
  'ipfs': { label: 'IPFS', color: 'text-blue-400', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
  'local': { label: 'Local DB', color: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/20' },
};

export default function ResolutionEvidence({ marketId, marketStatus }) {
  const [evidence, setEvidence] = useState(null);
  const [loading, setLoading] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (marketStatus !== 'resolved' || !marketId) return;
    setLoading(true);
    api.get(`/oracle/evidence/${marketId}`)
      .then(res => {
        setEvidence(res.data);
        setError(null);
      })
      .catch(() => setError('not_found'))
      .finally(() => setLoading(false));
  }, [marketId, marketStatus]);

  if (marketStatus !== 'resolved') return null;
  if (loading) {
    return (
      <div className="bg-[#171923] rounded-xl p-4 border border-[#1e2130] animate-pulse">
        <div className="h-5 bg-[#1e2130] rounded w-48"></div>
      </div>
    );
  }
  if (error || !evidence) return null;

  const ev = evidence.evidence;
  const storageInfo = STORAGE_LABELS[evidence.storage_type] || STORAGE_LABELS.local;
  const sources = ev?.oracle_sources || [];
  const consensus = ev?.consensus || {};

  return (
    <div className="bg-[#171923] rounded-xl border border-[#1e2130] overflow-hidden">
      {/* Header — always visible */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center justify-between p-4 hover:bg-[#1e2130]/30 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 flex items-center justify-center">
            <Shield className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-left">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-white">Resolution Evidence</span>
              <CheckCircle className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <span className="text-[11px] text-slate-500">
              Stored on {storageInfo.label} — immutable audit trail
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${storageInfo.bg} ${storageInfo.color} border ${storageInfo.border}`}>
            <Layers className="w-3 h-3" />
            0G DA Layer
          </span>
          {expanded ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
        </div>
      </button>

      {/* Expandable content */}
      {expanded && (
        <div className="px-4 pb-4 border-t border-[#1e2130]">
          {/* Resolution outcome */}
          <div className="mt-4 mb-4 flex items-center gap-3">
            <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${
              ev?.resolution === 'YES' ? 'bg-green-500/10' : ev?.resolution === 'NO' ? 'bg-red-500/10' : 'bg-slate-500/10'
            }`}>
              {ev?.resolution === 'YES'
                ? <CheckCircle className="w-5 h-5 text-green-400" />
                : <XCircle className="w-5 h-5 text-red-400" />
              }
            </div>
            <div>
              <p className="text-sm font-semibold text-white">
                Resolved: <span className={ev?.resolution === 'YES' ? 'text-green-400' : 'text-red-400'}>{ev?.resolution}</span>
              </p>
              <p className="text-[11px] text-slate-500">
                {ev?.resolution_timestamp ? new Date(ev.resolution_timestamp).toLocaleString() : 'Unknown'}
              </p>
            </div>
          </div>

          {/* Oracle Sources */}
          {sources.length > 0 && (
            <div className="mb-4">
              <h4 className="text-[11px] font-medium text-slate-500 uppercase tracking-wider mb-2">Oracle Sources ({sources.length})</h4>
              <div className="space-y-1.5">
                {sources.map((s, i) => (
                  <div key={i} className="flex items-center justify-between bg-[#0f1116] rounded-lg px-3 py-2.5 border border-[#1e2130]">
                    <div className="flex items-center gap-2">
                      <div className={`w-1.5 h-1.5 rounded-full ${
                        s.outcome === 'yes' ? 'bg-green-400' : s.outcome === 'no' ? 'bg-red-400' : 'bg-slate-500'
                      }`} />
                      <span className="text-xs font-medium text-white capitalize">{s.source}</span>
                      {s.chain && (
                        <span className="text-[10px] text-slate-600 bg-[#1e2130] px-1.5 py-0.5 rounded">{s.chain}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {s.value != null && (
                        <span className="text-xs text-slate-400 font-mono">
                          {typeof s.value === 'number' ? `$${s.value.toLocaleString(undefined, { maximumFractionDigits: 2 })}` : String(s.value).slice(0, 30)}
                        </span>
                      )}
                      <span className={`text-[10px] font-bold uppercase ${
                        s.outcome === 'yes' ? 'text-green-400' : s.outcome === 'no' ? 'text-red-400' : 'text-slate-500'
                      }`}>
                        {s.outcome || 'N/A'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Consensus */}
          <div className="mb-4 grid grid-cols-3 gap-2">
            <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130] text-center">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Consensus</p>
              <p className={`text-sm font-bold ${consensus.agreed ? 'text-green-400' : 'text-yellow-400'}`}>
                {consensus.agreed ? 'Agreed' : 'Split'}
              </p>
            </div>
            <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130] text-center">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Confidence</p>
              <p className="text-sm font-bold text-white">{Math.round((consensus.confidence || 0) * 100)}%</p>
            </div>
            <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130] text-center">
              <p className="text-[10px] text-slate-500 uppercase tracking-wider mb-1">Sources</p>
              <p className="text-sm font-bold text-white">{consensus.sources_agreed || 0}/{consensus.sources_total || 0}</p>
            </div>
          </div>

          {/* Storage Details */}
          <div className="mb-4">
            <h4 className="text-[11px] font-medium text-slate-500 uppercase tracking-wider mb-2">Storage Proof</h4>
            <div className="bg-[#0f1116] rounded-lg p-3 border border-[#1e2130] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 flex items-center gap-1"><Database className="w-3 h-3" /> Storage</span>
                <span className={`text-[11px] font-medium ${storageInfo.color}`}>{storageInfo.label}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 flex items-center gap-1"><Hash className="w-3 h-3" /> Attestation</span>
                <span className="text-[11px] text-slate-300 font-mono truncate ml-2 max-w-[200px]" title={evidence.evidence_hash}>
                  {evidence.evidence_hash ? `${evidence.evidence_hash.slice(0, 10)}...${evidence.evidence_hash.slice(-8)}` : 'N/A'}
                </span>
              </div>
              {evidence.tx_hash && (
                <div className="flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 flex items-center gap-1"><Layers className="w-3 h-3" /> TX Hash</span>
                  <span className="text-[11px] text-slate-300 font-mono truncate ml-2 max-w-[200px]" title={evidence.tx_hash}>
                    {evidence.tx_hash.slice(0, 10)}...{evidence.tx_hash.slice(-8)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="w-3 h-3" /> Stored</span>
                <span className="text-[11px] text-slate-300">
                  {evidence.stored_at ? new Date(evidence.stored_at).toLocaleString() : 'N/A'}
                </span>
              </div>
            </div>
          </div>

          {/* Verify on 0G Explorer */}
          {evidence.explorer_url && (
            <a
              href={evidence.explorer_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center gap-2 w-full py-2.5 bg-emerald-500/[0.07] text-emerald-400 border border-emerald-500/15 rounded-lg text-sm font-medium hover:bg-emerald-500/10 transition-colors mb-3"
            >
              <ExternalLink className="w-4 h-4" />
              Verify on 0G Explorer
            </a>
          )}

          {/* MiCA compliance note */}
          <p className="text-[10px] text-slate-600 text-center leading-relaxed">
            This resolution is permanently stored on 0G's data availability layer.
            Full compliance with MiCA Article 68 record-keeping requirements.
            Evidence is immutable and independently verifiable.
          </p>
        </div>
      )}
    </div>
  );
}
