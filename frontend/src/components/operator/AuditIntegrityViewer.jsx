import React, { useState, useEffect } from 'react';
import api from '../../services/api';
import { Blocks, AlertTriangle, RefreshCw, CheckCircle2 } from 'lucide-react';

export default function AuditIntegrityViewer({ canSync }) {
  const [ledgerData, setLedgerData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const verifyLedger = async (sync = false) => {
    setLoading(true);
    setError(null);
    try {
      if (sync) await api.post('/audit/sync-ledger');
      const res = await api.get('/audit/verify-chain');
      setLedgerData(res.data);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to verify the audit chain.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    verifyLedger();
  }, []);

  const pending = ledgerData?.status === 'AUDIT_EVENTS_UNANCHORED';
  const verified = ledgerData?.isValid;
  const statusTitle = ledgerData?.status === 'LEDGER_EMPTY' ? 'No blocks to verify'
    : pending ? 'Audit events awaiting an anchor'
      : verified ? 'Recorded chain verified' : 'Audit chain integrity check failed';

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <h3 className="card-title" style={{ margin: 0 }}>
          <Blocks size={22} color="var(--gov-blue-dark)" />
          <span>Security audit chain</span>
        </h3>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {canSync && pending && (
            <button type="button" className="btn btn-secondary" onClick={() => verifyLedger(true)} disabled={loading}>
              Anchor pending events
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={() => verifyLedger()} disabled={loading}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Verify chain</span>
          </button>
        </div>
      </div>

      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1.25rem' }}>
        Verify the SHA-256 links between recorded audit events in MySQL.
      </p>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertTriangle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Ledger Verification Status Strip */}
      {ledgerData && (
        <div role="status" style={{
          background: pending ? 'var(--bg-subtle)' : verified ? 'var(--gov-green-soft)' : 'var(--gov-red-soft)',
          border: '1px solid var(--border-light)',
          borderRadius: 'var(--radius-md)',
          padding: '1rem',
          marginBottom: '1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {verified ? (
              <CheckCircle2 size={20} color="var(--gov-green)" />
            ) : (
              <AlertTriangle size={20} color={pending ? 'var(--gov-saffron)' : 'var(--gov-red)'} />
            )}
            <div>
              <strong>{statusTitle}</strong>
              <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                {ledgerData.totalBlocks} anchored · {ledgerData.unanchoredEvents} pending
              </div>
              {ledgerData.legacyBlocks > 0 && (
                <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  {ledgerData.legacyBlocks} legacy blocks cover identity, event type, authentication method and time.
                </div>
              )}
              {ledgerData.reason && (
                <div style={{ fontSize: '0.8rem' }}>
                  {ledgerData.reason} {ledgerData.brokenAtBlock && `Block #${ledgerData.brokenAtBlock}.`}
                </div>
              )}
            </div>
          </div>

        </div>
      )}

      {/* Chained Blocks Visualizer */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', maxHeight: '300px', overflowY: 'auto' }}>
        {ledgerData?.chain && ledgerData.chain.length > 0 ? (
          ledgerData.chain.map((blk) => (
            <div
              key={blk.blockIndex}
              style={{
                padding: '0.75rem',
                border: '1px solid var(--border-light)',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-subtle)',
                fontSize: '0.8rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem', fontWeight: 600 }}>
                <span style={{ color: 'var(--gov-blue-dark)' }}>Block #{blk.blockIndex} • {blk.eventType.replace(/_/g, ' ').toUpperCase()}</span>
                <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{new Date(blk.timestamp).toLocaleTimeString('en-IN')}</span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontFamily: 'monospace', fontSize: '0.72rem', color: 'var(--text-secondary)' }}>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Previous Hash: </span>
                  <span title={blk.previousHash}>{blk.previousHash.slice(0, 16)}...</span>
                </div>
                <div>
                  <span style={{ color: 'var(--text-muted)' }}>Block Hash: </span>
                  <span title={blk.blockHash} style={{ fontWeight: 600, color: 'var(--gov-blue-darkest)' }}>{blk.blockHash.slice(0, 16)}...</span>
                </div>
              </div>
            </div>
          ))
        ) : (
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textAlign: 'center', padding: '1rem 0' }}>
              {loading ? 'Checking audit chain…' : 'No audit blocks to display.'}
          </p>
        )}
      </div>
    </div>
  );
}
