import React, { useState } from 'react';
import { Search, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { fmtDate } from './bis-workflows';

const grievanceCategories = {
  card_issue: 'Card Issue',
  hospital_service: 'Hospital Service',
  claim_denial: 'Claim Denial',
  ekyc_issue: 'e-KYC Issue',
  family_update: 'Family Update',
  payment_delay: 'Payment Delay',
  general: 'General',
};

const grievanceStatusLabel = {
  open: 'Open',
  in_progress: 'In Progress',
  resolved: 'Resolved',
  closed: 'Closed',
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function GrievanceTrack({ embedded = false }) {
  const c = useCopy();
  const [trackingId, setTrackingId] = useState('');
  const [result, setResult] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function track(event) {
    event.preventDefault();
    const id = trackingId.trim();
    setError('');
    setResult(null);
    setNotFound(false);
    if (!UUID_RE.test(id)) {
      setNotFound(true);
      return;
    }
    setLoading(true);
    try {
      const { data, error: err } = await supabase.rpc('st_track_grievance', { p_id: id });
      if (err) throw err;
      if (!data) {
        setNotFound(true);
      } else {
        setResult(data);
      }
    } catch (e) {
      setError(e.message || c.trackError);
    } finally {
      setLoading(false);
    }
  }

  const statusIcon = (status) => {
    switch (status) {
      case 'resolved': return <CheckCircle2 size={16} />;
      case 'in_progress': return <Clock size={16} />;
      case 'closed': return <CheckCircle2 size={16} />;
      default: return <AlertCircle size={16} />;
    }
  };

  const Wrapper = embedded ? 'div' : 'main';
  const wrapperProps = embedded ? {} : { className: 'wrap inner-page narrow', id: 'main' };

  return (
    <Wrapper {...wrapperProps}>
      <p className="section-label"><span />{c.trackTitle}</p>
      {embedded ? <h2>{c.trackTitle}</h2> : <h1>{c.trackTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.trackIntro}</p>
        <form className="stack" onSubmit={track}>
          <label>
            {c.trackLabel}
            <input
              type="text"
              value={trackingId}
              onChange={e => setTrackingId(e.target.value)}
              placeholder={c.trackPlaceholder}
              maxLength={60}
              required
              disabled={loading}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <button className="primary" disabled={loading || !trackingId.trim()}>
            <Search size={16} /> {loading ? c.loading : c.trackCheck}
          </button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {notFound && <p className="muted" role="status">{c.trackNotFound}</p>}
        {result && (
          <div className="record grievance-card" style={{ marginTop: 16 }}>
            <div>
              <div className="grievance-header">
                <div>
                  <strong>{result.subject}</strong>
                  <span className={`pill status-${result.status}`}>{grievanceStatusLabel[result.status] || result.status}</span>
                </div>
                <div>
                  <small>{result.id}</small>
                  <small>{c.trackCreated} {fmtDate(result.created_at)}</small>
                </div>
              </div>
              <p className="muted">{grievanceCategories[result.category] || result.category} · {c.grievancePriority} {result.priority}</p>
              <p className="muted">{c.trackUpdated} {fmtDate(result.updated_at)}</p>
              {result.resolution ? (
                <div className="resolution">
                  <strong>{c.trackResolution}</strong>
                  <p>{result.resolution}</p>
                  {result.resolved_at && <small>{fmtDate(result.resolved_at)}</small>}
                </div>
              ) : (
                <p className="muted">{c.trackNoResolution}</p>
              )}
            </div>
            <div className="grievance-status-icon">
              {statusIcon(result.status)}
            </div>
          </div>
        )}
      </section>
    </Wrapper>
  );
}
