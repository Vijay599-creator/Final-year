import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, FileCheck, Clock, CheckCircle2, XCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';

export default function IsaApproverDashboard({ onOpenSecurity }) {
  const { user } = useAuth();
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const { data } = await api.get('/roles/dashboard');
        setDashboard(data);
      } catch (err) {
        setError(err.response?.data?.error || 'Unable to load ISA dashboard.');
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, []);

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div className="dashboard-header" style={{ background: 'none', border: 'none', padding: 0 }}>
        <div className="dashboard-title-row">
          <div>
            <span className="nha-badge">ISA Approver</span>
            <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--gov-blue-darkest)' }}>
              {user?.name || 'ISA Approver Dashboard'}
            </h2>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: '0.25rem' }}>
              Insurance Support Agency — review and approve beneficiary cases
            </p>
          </div>
          <button type="button" className="btn btn-secondary" onClick={onOpenSecurity}>
            <KeyRound size={16} /> Passkey settings
          </button>
        </div>
      </div>

      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {loading && <p role="status">Loading ISA dashboard…</p>}

      {dashboard && (
        <>
          <div className="stats-grid" style={{ marginTop: '1.5rem' }}>
            <div className="stat-card">
              <div className="stat-card-header">Pending ISA Reviews</div>
              <div className="stat-card-value">{dashboard.stats?.pendingIsaReviews ?? 0}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-header">Completed Reviews</div>
              <div className="stat-card-value">{dashboard.stats?.completedIsaReviews ?? 0}</div>
            </div>
            <div className="stat-card">
              <div className="stat-card-header">Your Role</div>
              <div className="stat-card-value" style={{ fontSize: '1.1rem' }}>{dashboard.roleTitle}</div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: '1.5rem' }}>
            <section className="card">
              <h3 className="card-title"><FileCheck size={20} /> ISA review queue</h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                Cases requiring ISA approval will appear here. Review beneficiary eligibility, 
                verify documentation, and approve or reject with recorded justification.
              </p>
              <div style={{ marginTop: '1rem', padding: '1rem', background: 'var(--bg-subtle)', borderRadius: 'var(--radius-md)' }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  No pending cases at this time. New cases from hospital operators and CSCs will be queued for your review.
                </p>
              </div>
            </section>

            <section className="card">
              <h3 className="card-title"><ShieldCheck size={20} /> Your permissions</h3>
              <ul style={{ paddingLeft: '1.25rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                {dashboard.permissions?.map((perm) => (
                  <li key={perm}>{perm.replace(/_/g, ' ')}</li>
                ))}
              </ul>
            </section>

            <section className="card">
              <h3 className="card-title"><Clock size={20} /> Recent activity</h3>
              {dashboard.recentActivity?.length > 0 ? (
                dashboard.recentActivity.map((event) => (
                  <div key={event.id} style={{ padding: '0.5rem 0', borderBottom: '1px solid var(--border-light)' }}>
                    <div style={{ fontWeight: 600 }}>{event.event_type.replace(/_/g, ' ')}</div>
                    <time dateTime={event.created_at} style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {new Date(event.created_at).toLocaleString()}
                    </time>
                  </div>
                ))
              ) : (
                <p style={{ color: 'var(--text-muted)' }}>No recent activity.</p>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
}