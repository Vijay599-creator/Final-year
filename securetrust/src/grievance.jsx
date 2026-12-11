import React, { useState, useEffect } from 'react';
import { MessageSquare, AlertCircle, CheckCircle2, Clock, Send } from 'lucide-react';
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

export function Grievance({ embedded = false }) {
  const c = useCopy();
  const [grievances, setGrievances] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [category, setCategory] = useState('general');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [beneficiaryId, setBeneficiaryId] = useState(null);

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) return;

        const { data: bens } = await supabase
          .from('st_beneficiaries')
          .select('id')
          .eq('owner_id', userData.user.id)
          .limit(1);

        if (bens && bens.length > 0) {
          setBeneficiaryId(bens[0].id);
          const { data, error: err } = await supabase
            .from('st_grievances')
            .select('*')
            .eq('beneficiary_id', bens[0].id)
            .order('created_at', { ascending: false });
          if (active) {
            if (err) throw err;
            setGrievances(data || []);
          }
        } else {
          if (active) setGrievances([]);
        }
      } catch (e) {
        if (active) setError(e.message || c.grievanceError);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (!beneficiaryId) {
      setError(c.grievanceNoBeneficiary);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data, error: err } = await supabase
        .from('st_grievances')
        .insert({
          beneficiary_id: beneficiaryId,
          category,
          subject: subject.trim(),
          description: description.trim(),
          priority,
          status: 'open',
        })
        .select()
        .single();
      if (err) throw err;
      setNotice(c.grievanceSubmitted);
      setSubject('');
      setDescription('');
      setCategory('general');
      setPriority('medium');
      setGrievances(prev => [data, ...(prev || [])]);
    } catch (e) {
      setError(e.message || c.grievanceError);
    } finally {
      setBusy(false);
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
      <p className="section-label"><span />{c.grievanceTitle}</p>
      {embedded ? <h2>{c.grievanceTitle}</h2> : <h1>{c.grievanceTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.grievanceIntro}</p>
        <p className="muted">{c.grievanceNote}</p>
        <form className="stack" onSubmit={submit}>
          <label>
            {c.grievanceCategory}
            <select value={category} onChange={e => setCategory(e.target.value)} disabled={busy}>
              {Object.entries(grievanceCategories).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>
            {c.grievanceSubject}
            <input
              type="text"
              value={subject}
              onChange={e => setSubject(e.target.value)}
              maxLength={200}
              required
              disabled={busy}
              placeholder={c.grievanceSubjectPlaceholder}
            />
          </label>
          <label>
            {c.grievanceDescription}
            <textarea
              rows={5}
              value={description}
              onChange={e => setDescription(e.target.value)}
              maxLength={2000}
              required
              disabled={busy}
              placeholder={c.grievanceDescriptionPlaceholder}
            />
          </label>
          <label>
            {c.grievancePriority}
            <select value={priority} onChange={e => setPriority(e.target.value)} disabled={busy}>
              <option value="low">{c.grievancePriorityLow}</option>
              <option value="medium">{c.grievancePriorityMedium}</option>
              <option value="high">{c.grievancePriorityHigh}</option>
            </select>
          </label>
          <button className="primary" disabled={busy || !subject.trim() || !description.trim()}>
            <Send size={16} /> {busy ? c.loading : c.grievanceSubmit}
          </button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
      </section>
      <section className="panel">
        <h2>{c.grievanceMyGrievances}</h2>
        {loading && <p role="status">{c.loading}</p>}
        {!loading && grievances && grievances.length === 0 && <p className="muted">{c.grievanceNoGrievances}</p>}
        {!loading && grievances && grievances.length > 0 && (
          <div className="grievances-list">
            {grievances.map(g => (
              <div className="record grievance-card" key={g.id}>
                <div>
                  <div className="grievance-header">
                    <div>
                      <strong>{g.subject}</strong>
                      <span className={`pill status-${g.status}`}>{grievanceStatusLabel[g.status] || g.status}</span>
                    </div>
                    <div>
                      <small>{g.id}</small>
                      <small>{fmtDate(g.created_at)}</small>
                    </div>
                  </div>
                  <p className="muted">{grievanceCategories[g.category] || g.category} · {c.grievancePriority} {g.priority}</p>
                  <p>{g.description}</p>
                  {g.resolution && (
                    <div className="resolution">
                      <strong>{c.grievanceResolution}</strong>
                      <p>{g.resolution}</p>
                      {g.resolved_at && <small>{fmtDate(g.resolved_at)}</small>}
                    </div>
                  )}
                </div>
                <div className="grievance-status-icon">
                  {statusIcon(g.status)}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2>{c.grievanceHowTo}</h2>
        <ol>
          <li>{c.grievanceStep1}</li>
          <li>{c.grievanceStep2}</li>
          <li>{c.grievanceStep3}</li>
          <li>{c.grievanceStep4}</li>
        </ol>
        <p className="muted">{c.grievanceDisclaimer}</p>
      </section>
    </Wrapper>
  );
}
