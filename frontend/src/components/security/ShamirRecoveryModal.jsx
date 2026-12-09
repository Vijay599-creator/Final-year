import React, { useState } from 'react';
import api from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { combineShares, createRecoveryEnrollment } from '../../services/shamir';
import { enrollRecoveryWithPasskey } from '../../services/webauthn';
import { isProtectedShare, openRecoveryFile, proofCommitment, recoveryProof } from '../../services/protectedFile';
import { KeyRound, ShieldAlert, AlertCircle, Users, Copy, Check, X, Loader2 } from 'lucide-react';

export default function ShamirRecoveryModal({ onClose, initialMode = 'generate', onRecovered = null }) {
  const { loginSuccess, user } = useAuth();
  const canEnroll = ['hospital_operator', 'csc_operator', 'agency_operator', 'admin'].includes(user?.role);
  const [activeTab, setActiveTab] = useState(canEnroll ? initialMode : 'reconstitute');
  const [sharesData, setSharesData] = useState(null);
  const [copiedIdx, setCopiedIdx] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [file, setFile] = useState(null);
  const [restored, setRestored] = useState(null);
  const [reopenFile, setReopenFile] = useState(false);

  // Recovery inputs (3 shares)
  const [share1, setShare1] = useState('');
  const [share2, setShare2] = useState('');
  const [share3, setShare3] = useState('');
  const [operatorId, setOperatorId] = useState('');

  // 1. Generate 3-of-5 Shares
  const handleGenerate = async () => {
    setLoading(true);
    setError(null);
    try {
      const { commitment, shares, protectedFile } = await createRecoveryEnrollment(globalThis.crypto, { file, userId: user.id });
      const data = await enrollRecoveryWithPasskey(commitment, protectedFile);
      setSharesData({ shares, validForDays: data.validForDays });
    } catch (err) {
      const message = globalThis.crypto?.subtle
        ? 'Unable to enroll trustee shares. Please try again.'
        : 'Recovery enrollment requires HTTPS or localhost.';
      setError(err.response?.data?.error || err.message || message);
    } finally {
      setLoading(false);
    }
  };

  // 2. Reconstitute 3-of-5 Shares
  const handleReconstitute = async (e) => {
    e.preventDefault();
    const shares = [share1, share2, share3].map((share) => share.trim());
    const protectedEnrollment = shares.every(isProtectedShare);
    let secret;
    try {
      secret = combineShares(shares);
      if (reopenFile && !protectedEnrollment) throw new Error('Enter the tagged shares for the protected file.');
    } catch (err) {
      setError(err.message);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const recoveryKey = await recoveryProof(secret, protectedEnrollment);
      if (reopenFile) {
        const commitment = await proofCommitment(recoveryKey);
        const { data } = await api.post('/recovery/protected-file', { commitment });
        const recovered = await openRecoveryFile(data.protectedFile, secret, user.id, commitment);
        setRestored({ file: recovered });
      } else {
        const { data } = await api.post('/recovery/recover', {
          recoveryKey,
          operatorIdentifier: operatorId.trim(),
        });
        if (data.protectedFile) {
          setRestored({ user: data.user });
          try {
            const commitment = await proofCommitment(recoveryKey);
            const recovered = await openRecoveryFile(data.protectedFile, secret, data.user.id, commitment);
            setRestored({ user: data.user, file: recovered });
          } catch {
            setError('Account access was restored. The protected file could not be opened.');
          }
        } else {
          await onRecovered?.();
          loginSuccess(data.user);
          onClose();
        }
      }
      setShare1('');
      setShare2('');
      setShare3('');
    } catch (err) {
      setError(err.response?.data?.error || 'Emergency reconstitution failed. Ensure 3 valid shares are provided.');
    } finally {
      setLoading(false);
    }
  };

  async function closeRecovery() {
    try {
      if (restored?.user) {
        await onRecovered?.();
        loginSuccess(restored.user);
      }
      onClose();
    } catch (err) {
      setError(err.message || 'Account recovery succeeded. Sign in to resume the workflow.');
    }
  }

  function downloadRecoveredFile() {
    const url = URL.createObjectURL(new Blob([restored.file.contents], { type: 'application/octet-stream' }));
    const download = document.createElement('a');
    download.href = url;
    download.download = restored.file.name;
    download.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const copyToClipboard = async (text, idx) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIdx(idx);
    } catch {
      setError('Clipboard access is unavailable. Copy the share from the displayed text.');
    }
  };

  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      background: 'rgba(15, 23, 42, 0.7)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '1rem',
    }}>
      <div className="card" style={{
        maxWidth: '680px',
        width: '100%',
        maxHeight: '90vh',
        overflowY: 'auto',
        background: '#ffffff',
        position: 'relative',
        margin: 0,
      }}>
        {/* Close Button */}
        <button
          type="button"
          onClick={closeRecovery}
          aria-label="Close recovery"
          disabled={loading}
          style={{
            position: 'absolute',
            top: '1rem',
            right: '1rem',
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
          }}
        >
          <X size={20} />
        </button>

        <h3 className="card-title">
          <KeyRound size={22} color="var(--gov-blue-dark)" />
          <span>3-of-5 Shamir Secret Sharing Emergency Recovery</span>
        </h3>

        {!restored && <div className="auth-tabs" style={{ marginBottom: '1.25rem' }}>
          {canEnroll && (
            <button
              type="button"
              className={`auth-tab ${activeTab === 'generate' ? 'active' : ''}`}
              onClick={() => { setActiveTab('generate'); setError(null); }}
              disabled={loading}
            >
              <Users size={16} />
              <span>Generate Trustee Shares</span>
            </button>
          )}

          <button
            type="button"
            className={`auth-tab ${activeTab === 'reconstitute' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('reconstitute');
              setSharesData(null);
              setFile(null);
              setCopiedIdx(null);
              setError(null);
            }}
            disabled={loading}
          >
            <ShieldAlert size={16} />
            <span>Emergency 3-of-5 Reconstitution</span>
          </button>
        </div>}

        {error && (
          <div className="alert alert-error">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        {/* ----------------- TAB 1: GENERATE SHARES ----------------- */}
        {restored && (
          <div className="form-group">
            {restored.file && (
              <button type="button" className="btn btn-primary" onClick={downloadRecoveredFile}>Download recovered file</button>
            )}
            <button type="button" className="btn btn-secondary" onClick={closeRecovery}>Continue to portal</button>
          </div>
        )}

        {!restored && canEnroll && activeTab === 'generate' && (
          <div>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
              Generate five trustee shares for this account. A new set replaces the previous set.
            </p>

            {!sharesData ? (
              <>
                <div className="form-group">
                  <label className="form-label" htmlFor="protected-recovery-file">File to protect (optional, up to 256 KiB)</label>
                  <input id="protected-recovery-file" type="file" disabled={loading}
                    onChange={(event) => setFile(event.target.files?.[0] || null)} />
                </div>
                <button type="button" className="btn btn-primary btn-block" onClick={handleGenerate} disabled={loading}>
                  {loading ? 'Enrolling trustee shares…' : 'Generate five trustee shares'}
                </button>
              </>
            ) : (
              <div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.25rem' }}>
                  {sharesData.shares.map((s, idx) => (
                    <div
                      key={s.x}
                      style={{
                        padding: '0.75rem',
                        border: '1px solid var(--border-light)',
                        borderRadius: 'var(--radius-md)',
                        background: 'var(--bg-subtle)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                        <strong style={{ color: 'var(--gov-blue-dark)' }}>
                          Share #{s.x} — {s.trusteeTitle}
                        </strong>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          style={{ minHeight: '28px', padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                          onClick={() => copyToClipboard(s.shareHex, idx)}
                        >
                          {copiedIdx === idx ? <Check size={12} color="var(--gov-green)" /> : <Copy size={12} />}
                          <span>{copiedIdx === idx ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                      <div style={{ fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--text-secondary)', wordBreak: 'break-all' }}>
                        {s.shareHex}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="alert alert-info" style={{ fontSize: '0.75rem' }}>
                  Give one share to each designated trustee. The shares can be used once within {sharesData.validForDays} days.
                </div>
              </div>
            )}
          </div>
        )}

        {/* ----------------- TAB 2: RECONSTITUTE 3-OF-5 ----------------- */}
        {!restored && activeTab === 'reconstitute' && (
          <form onSubmit={handleReconstitute}>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
              Enter the account username or email and three distinct trustee shares from its current enrollment.
            </p>

            {canEnroll && (
              <label className="form-label">
                <input type="checkbox" checked={reopenFile} onChange={(event) => setReopenFile(event.target.checked)} />
                Open a previously recovered file for this account
              </label>
            )}
            {!reopenFile && <div className="form-group">
              <label className="form-label" htmlFor="rec-operator-id">
                Operator or administrator username or email
              </label>
              <input
                id="rec-operator-id"
                type="text"
                className="form-input"
                value={operatorId}
                onChange={(e) => setOperatorId(e.target.value)}
                autoComplete="username"
                maxLength={255}
                required
              />
            </div>}

            <div className="form-group">
              <label className="form-label" htmlFor="share-1-input">
                Trustee Share #1
              </label>
              <input
                id="share-1-input"
                type="password"
                className="form-input"
                placeholder="Paste Share 1 (e.g. from SHA Director or Hospital Supt)"
                value={share1}
                onChange={(e) => setShare1(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={70}
                style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="share-2-input">
                Trustee Share #2
              </label>
              <input
                id="share-2-input"
                type="password"
                className="form-input"
                placeholder="Paste Share 2 (e.g. from DHO or NHA Admin)"
                value={share2}
                onChange={(e) => setShare2(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={70}
                style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                required
              />
            </div>

            <div className="form-group">
              <label className="form-label" htmlFor="share-3-input">
                Trustee Share #3
              </label>
              <input
                id="share-3-input"
                type="password"
                className="form-input"
                placeholder="Paste Share 3 (e.g. from Audit Lead)"
                value={share3}
                onChange={(e) => setShare3(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                maxLength={70}
                style={{ fontFamily: 'monospace', fontSize: '0.8rem' }}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary btn-block"
              disabled={loading}
              style={{ marginTop: '1.25rem' }}
            >
              {loading ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Verifying recovery key…</span>
                </>
              ) : (
                <>
                  <KeyRound size={16} />
                  <span>{reopenFile ? 'Open recovered file' : 'Execute 3-of-5 Emergency Recovery'}</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
