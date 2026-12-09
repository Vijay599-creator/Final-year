import React, { lazy, Suspense, useEffect, useState } from 'react';
import { KeyRound, QrCode, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import ShamirRecoveryModal from '../components/security/ShamirRecoveryModal';
import AuditIntegrityViewer from '../components/operator/AuditIntegrityViewer';

const ROLE_TITLES = {
  hospital_operator: 'Hospital operator',
  csc_operator: 'CSC Operator',
  agency_operator: 'Agency Operator',
  isa_approver: 'ISA Approver',
  sha_approver: 'SHA Approver',
  admin: 'Administrator',
  auditor: 'Auditor',
};
const QrScannerModal = lazy(() => import('../components/operator/QrScannerModal'));

export default function OperatorDashboard({ onOpenSecurity }) {
  const { user } = useAuth();
  const canVerify = ['hospital_operator', 'csc_operator', 'agency_operator', 'admin'].includes(user?.role);
  const [stats, setStats] = useState(null);
  const [dashboardError, setDashboardError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState(null);
  const [searchError, setSearchError] = useState(null);
  const [searching, setSearching] = useState(false);
  const [isQrScannerOpen, setIsQrScannerOpen] = useState(false);
  const [isShamirModalOpen, setIsShamirModalOpen] = useState(false);

  async function fetchDashboard() {
    setDashboardError(null);
    try {
      const { data } = await api.get('/operator/dashboard');
      setStats(data.stats);
    } catch (err) {
      setDashboardError(err.response?.data?.error || 'Unable to load the security dashboard.');
    }
  }

  useEffect(() => {
    fetchDashboard();
  }, []);

  async function handleSearch(event) {
    event.preventDefault();
    const query = searchQuery.trim();
    if (query.length < 2) return;

    setSearchError(null);
    setSearchResults(null);
    setSearching(true);
    try {
      const { data } = await api.get('/operator/search-beneficiary', { params: { query } });
      setSearchResults(data.results);
    } catch (err) {
      setSearchError(err.response?.data?.error || 'Unable to search verified accounts.');
    } finally {
      setSearching(false);
    }
  }

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div className="dashboard-header" style={{ background: 'none', border: 'none', padding: 0 }}>
        <div className="dashboard-title-row">
          <div>
            <span className="nha-badge">{ROLE_TITLES[user?.role]}</span>
            <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--gov-blue-darkest)' }}>
              {user?.name || 'Staff dashboard'}
            </h2>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            {canVerify && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => setIsQrScannerOpen(true)}>
                  <QrCode size={16} /> Verify beneficiary QR
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setIsShamirModalOpen(true)}>
                  <ShieldAlert size={16} /> Emergency recovery
                </button>
              </>
            )}
            <button type="button" className="btn btn-secondary" onClick={onOpenSecurity}>
              <KeyRound size={16} /> Passkey settings
            </button>
          </div>
        </div>
      </div>

      {dashboardError && <div className="alert alert-error" role="alert">{dashboardError}</div>}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.5rem', marginTop: '1.5rem' }}>
        {canVerify && (
          <section className="card">
            <h3 className="card-title"><Search size={20} /> Your verified accounts today</h3>
            {stats && <p>{stats.qrVerificationsToday} successful QR verifications today</p>}
            <form onSubmit={handleSearch} style={{ display: 'flex', gap: '0.5rem', margin: '1rem 0' }}>
              <input
                aria-label="Beneficiary name"
                type="search"
                className="form-input"
                placeholder="Beneficiary name"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                minLength={2}
                maxLength={100}
                disabled={searching}
                required
              />
              <button type="submit" className="btn btn-secondary" disabled={searching || searchQuery.trim().length < 2}>
                {searching ? 'Searching…' : 'Search'}
              </button>
            </form>
            {searchError && <div role="alert" className="alert alert-error">{searchError}</div>}
            {searchResults?.length === 0 && <p role="status">No verified accounts match this name.</p>}
            {searchResults?.length > 0 && (
              <ul style={{ paddingLeft: '1.25rem' }}>
                {searchResults.map((account) => (
                  <li key={account.id}>{account.full_name}{account.state_code && ` · ${account.state_code}`}</li>
                ))}
              </ul>
            )}
          </section>
        )}

        <section className="card">
          <h3 className="card-title"><ShieldCheck size={20} /> Recent security events</h3>
          {stats?.recentAuditEvents.map((event) => (
            <div key={event.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border-light)' }}>
              <div style={{ fontWeight: 600 }}>{event.event_type.replace(/_/g, ' ')}</div>
              <time dateTime={event.created_at} style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {new Date(event.created_at).toLocaleString()}
              </time>
            </div>
          ))}
          {stats?.recentAuditEvents.length === 0 && <p>No security events recorded.</p>}
          {!stats && !dashboardError && <p role="status">Loading security events…</p>}
        </section>
      </div>

      {['admin', 'auditor'].includes(user?.role) && (
        <div style={{ marginTop: '1.5rem' }}><AuditIntegrityViewer canSync={user?.role === 'admin'} /></div>
      )}

      {isQrScannerOpen && (
        <Suspense fallback={<p role="status">Loading QR scanner…</p>}>
          <QrScannerModal onClose={() => setIsQrScannerOpen(false)} onVerified={fetchDashboard} />
        </Suspense>
      )}
      {isShamirModalOpen && (
        <ShamirRecoveryModal onClose={() => setIsShamirModalOpen(false)} />
      )}
    </div>
  );
}
