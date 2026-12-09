import React, { useEffect, useState } from 'react';
import { KeyRound } from 'lucide-react';
import api from '../services/api';

export default function ReviewerDashboard({ title, onOpenSecurity }) {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    api.get('/roles/dashboard', { signal: controller.signal }).then(({ data }) => {
      setDashboard(data);
    }).catch(() => {
      if (!controller.signal.aborted) setError('Unable to load your security activity.');
    });
    return () => controller.abort();
  }, []);

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div className="dashboard-header">
        <div className="dashboard-title-row">
          <h2>{dashboard?.roleTitle ?? title}</h2>
          <button type="button" className="btn btn-secondary" onClick={onOpenSecurity}>
            <KeyRound size={16} /> Passkey settings
          </button>
        </div>
        <p>Case review and decisions are handled in the BIS Workflow Lab. This standalone workspace shows your SecureTrust security activity.</p>
      </div>
      <section className="card">
        <h3 className="card-title">Your recent security activity</h3>
        {error && <p role="alert">{error}</p>}
        {!dashboard && !error && <p role="status">Loading security activity…</p>}
        {dashboard?.recentActivity.length === 0 && <p>No security events recorded for your account.</p>}
        {dashboard?.recentActivity.length > 0 && (
          <ul style={{ paddingLeft: '1.25rem' }}>
            {dashboard.recentActivity.map((event) => (
              <li key={event.id}>
                {event.event_type.replace(/_/g, ' ')} ·{' '}
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
