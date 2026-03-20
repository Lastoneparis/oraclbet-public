import { useState } from 'react';
import { IDKitWidget, VerificationLevel } from '@worldcoin/idkit';
import { ShieldCheck, CheckCircle, Loader2, AlertCircle, Fingerprint } from 'lucide-react';
import api from '../utils/api';
import { useAuth } from '../context/AuthContext';

const WORLD_ID_APP_ID = 'app_staging_7c649b4afec375da4b0111e29bf15079';
const WORLD_ID_ACTION = 'verify-human-oraclbet';

export default function WorldIdVerify() {
  const { user, refreshUser } = useAuth();
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);

  const isWorldIdVerified = user?.world_id_verified === 1;

  const handleVerify = async (proof) => {
    try {
      setVerifying(true);
      setError('');
      await api.post('/auth/verify-worldid', {
        merkle_root: proof.merkle_root,
        nullifier_hash: proof.nullifier_hash,
        proof: proof.proof,
        verification_level: proof.verification_level,
      });
      setSuccess(true);
      await refreshUser();
    } catch (err) {
      setError(err.response?.data?.error || 'World ID verification failed. Please try again.');
    } finally {
      setVerifying(false);
    }
  };

  const onSuccess = () => {
    // IDKit handles its own success UI, we just wait for handleVerify to complete
  };

  if (isWorldIdVerified || success) {
    return (
      <div style={{
        padding: '20px',
        backgroundColor: 'rgba(34,197,94,0.08)',
        border: '1px solid rgba(34,197,94,0.2)',
        borderRadius: '12px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <div style={{
            width: '40px', height: '40px', borderRadius: '50%',
            background: 'linear-gradient(135deg, rgba(34,197,94,0.2), rgba(34,197,94,0.05))',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: '1px solid rgba(34,197,94,0.3)',
          }}>
            <CheckCircle style={{ width: '20px', height: '20px', color: '#4ade80' }} />
          </div>
          <div>
            <p style={{ fontSize: '15px', fontWeight: 600, color: '#4ade80' }}>Verified Human</p>
            <p style={{ fontSize: '12px', color: '#86efac', marginTop: '2px' }}>
              World ID verification complete — KYC Tier 3
            </p>
          </div>
        </div>

        <div style={{
          display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', marginTop: '16px',
        }}>
          {[
            { label: 'Unlimited Trading', desc: 'No dollar limits on positions' },
            { label: 'Dispute Voting', desc: 'Vote on contested market resolutions' },
            { label: 'Priority Payouts', desc: 'Faster settlement processing' },
            { label: 'Verified Badge', desc: 'Displayed on leaderboard & profile' },
          ].map((perk, i) => (
            <div key={i} style={{
              padding: '10px 12px',
              backgroundColor: 'rgba(34,197,94,0.06)',
              border: '1px solid rgba(34,197,94,0.12)',
              borderRadius: '8px',
            }}>
              <p style={{ fontSize: '12px', fontWeight: 600, color: '#4ade80' }}>{perk.label}</p>
              <p style={{ fontSize: '11px', color: '#86efac', marginTop: '2px' }}>{perk.desc}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div style={{
      padding: '24px',
      backgroundColor: '#171923',
      border: '1px solid #1e2130',
      borderRadius: '12px',
    }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '16px' }}>
        <div style={{
          width: '44px', height: '44px', borderRadius: '50%',
          background: 'linear-gradient(135deg, rgba(37,99,235,0.2), rgba(37,99,235,0.05))',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          border: '1px solid rgba(37,99,235,0.3)',
        }}>
          <Fingerprint style={{ width: '22px', height: '22px', color: '#60a5fa' }} />
        </div>
        <div>
          <h3 style={{ fontSize: '16px', fontWeight: 600, color: '#fff', margin: 0 }}>
            World ID Verification
          </h3>
          <p style={{ fontSize: '13px', color: '#94a3b8', margin: 0, marginTop: '2px' }}>
            Prove you are a unique human — upgrade to KYC Tier 3
          </p>
        </div>
      </div>

      {/* Info Banner */}
      <div style={{
        padding: '14px 16px',
        backgroundColor: 'rgba(37,99,235,0.06)',
        border: '1px solid rgba(37,99,235,0.15)',
        borderRadius: '10px',
        marginBottom: '20px',
      }}>
        <p style={{ fontSize: '13px', color: '#94a3b8', lineHeight: '1.5' }}>
          World ID uses zero-knowledge proofs to verify you are a unique human without exposing
          your identity. One person = one account — preventing market manipulation and
          Sybil attacks. Compliant with MiCA Articles 59-60.
        </p>
      </div>

      {/* Benefits */}
      <div style={{ marginBottom: '20px' }}>
        <p style={{ fontSize: '12px', fontWeight: 600, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '10px' }}>
          Tier 3 Benefits
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
          {[
            { icon: '∞', label: 'Unlimited trading — no dollar caps' },
            { icon: '⚖', label: 'Vote on disputed resolutions' },
            { icon: '⚡', label: 'Priority payout processing' },
            { icon: '✓', label: '"Verified Human" badge' },
          ].map((b, i) => (
            <div key={i} style={{
              padding: '10px 12px',
              backgroundColor: '#0f1116',
              border: '1px solid #1e2130',
              borderRadius: '8px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}>
              <span style={{ fontSize: '14px', width: '20px', textAlign: 'center' }}>{b.icon}</span>
              <span style={{ fontSize: '12px', color: '#cbd5e1' }}>{b.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div style={{
          marginBottom: '16px',
          padding: '12px 14px',
          backgroundColor: 'rgba(239,68,68,0.08)',
          border: '1px solid rgba(239,68,68,0.2)',
          borderRadius: '10px',
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          fontSize: '13px',
          color: '#f87171',
        }}>
          <AlertCircle style={{ width: '16px', height: '16px', flexShrink: 0 }} />
          {error}
        </div>
      )}

      {/* World ID Button */}
      <IDKitRequestWidget
        app_id={WORLD_ID_APP_ID}
        action={WORLD_ID_ACTION}
        verification_level="orb"
        handleVerify={handleVerify}
        onSuccess={onSuccess}
      >
        {({ open }) => (
          <button
            onClick={open}
            disabled={verifying}
            style={{
              width: '100%',
              padding: '14px 24px',
              background: verifying
                ? 'rgba(37,99,235,0.3)'
                : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              color: '#fff',
              border: 'none',
              borderRadius: '10px',
              fontSize: '15px',
              fontWeight: 600,
              cursor: verifying ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '10px',
              transition: 'all 0.2s',
              boxShadow: verifying ? 'none' : '0 4px 14px rgba(37,99,235,0.3)',
            }}
          >
            {verifying ? (
              <>
                <Loader2 style={{ width: '18px', height: '18px', animation: 'spin 1s linear infinite' }} />
                Verifying...
              </>
            ) : (
              <>
                <ShieldCheck style={{ width: '18px', height: '18px' }} />
                Verify with World ID
              </>
            )}
          </button>
        )}
      </IDKitRequestWidget>

      <p style={{ fontSize: '11px', color: '#64748b', textAlign: 'center', marginTop: '12px' }}>
        Powered by Worldcoin — zero-knowledge proof of personhood
      </p>
    </div>
  );
}
