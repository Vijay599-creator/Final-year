import React, { useState, useEffect } from 'react';
import { Activity, Clock, FileText, Hospital, IndianRupee, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { fmtDate } from './bis-workflows';

const claimStatusLabel = {
  submitted: 'Submitted',
  under_review: 'Under review',
  approved: 'Approved',
  rejected: 'Rejected',
  settled: 'Settled',
  pending: 'Pending',
};

const claimTypeLabel = {
  hospitalization: 'Hospitalization',
  daycare: 'Day Care',
  pre_post: 'Pre & Post Hospitalization',
  critical: 'Critical Illness',
};

export function ClaimsStatus({ embedded = false }) {
  const c = useCopy();
  const [claims, setClaims] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function loadClaims() {
      try {
        const { data, error: err } = await supabase
          .from('st_claims')
          .select('*, st_hospitals(name, district, state), st_members(full_name, relationship)')
          .order('submitted_at', { ascending: false });
        if (active) {
          if (err) throw err;
          setClaims(data || []);
        }
      } catch (e) {
        if (active) setError(e.message || c.claimsError);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadClaims();
    return () => { active = false; };
  }, []);

  const statusColor = (status) => {
    switch (status) {
      case 'approved': return 'status-approved';
      case 'settled': return 'status-settled';
      case 'rejected': return 'status-rejected';
      case 'under_review': return 'status-review';
      default: return 'status-pending';
    }
  };

  const Wrapper = embedded ? 'div' : 'main';
  const wrapperProps = embedded ? {} : { className: 'wrap inner-page narrow', id: 'main' };
  return (
    <Wrapper {...wrapperProps}>
      <p className="section-label"><span />{c.claimsTitle}</p>
      {embedded ? <h2>{c.claimsTitle}</h2> : <h1>{c.claimsTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.claimsIntro}</p>
        {loading && <p role="status">{c.loading}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {!loading && !error && claims && claims.length === 0 && <p className="muted">{c.claimsNoResults}</p>}
        {!loading && !error && claims && claims.length > 0 && (
          <div className="claims-list">
            {claims.map(claim => (
              <div className="record claim-card" key={claim.id}>
                <div>
                  <div className="claim-header">
                    <div>
                      <strong>{claimTypeLabel[claim.claim_type] || claim.claim_type}</strong>
                      <span className={`pill ${statusColor(claim.status)}`}>{claimStatusLabel[claim.status] || claim.status}</span>
                    </div>
                    <div>
                      <small>{claim.claim_reference || claim.id}</small>
                      <small>{fmtDate(claim.submitted_at)}</small>
                    </div>
                  </div>
                  <p>{claim.hospital_name || c.claimsHospitalNotSpecified}</p>
                  {claim.hospital_name && <p className="muted">{claim.st_hospitals?.district}, {claim.st_hospitals?.state}</p>}
                  {claim.admission_date && <p className="muted">{c.claimsAdmission} {new Date(claim.admission_date).toLocaleDateString()}</p>}
                  {claim.discharge_date && <p className="muted">{c.claimsDischarge} {new Date(claim.discharge_date).toLocaleDateString()}</p>}
                  {claim.amount_claimed !== null && (
                    <p><strong>{c.claimsAmountClaimed}</strong> ₹{Number(claim.amount_claimed).toLocaleString()}</p>
                  )}
                  {claim.amount_approved !== null && (
                    <p><strong>{c.claimsAmountApproved}</strong> ₹{Number(claim.amount_approved).toLocaleString()}</p>
                  )}
                  {claim.member_id && claim.st_members && (
                    <p className="muted">{c.claimsMember} {claim.st_members.full_name} ({claim.st_members.relationship})</p>
                  )}
                  {claim.remarks && <p className="muted">{c.claimsRemarks} {claim.remarks}</p>}
                </div>
                <div className="claim-timeline">
                  <div className="timeline-step completed">
                    <CheckCircle2 size={14} />
                    <span>{c.claimsSubmitted}</span>
                  </div>
                  {['under_review', 'approved', 'rejected', 'settled'].includes(claim.status) && (
                    <div className="timeline-step completed">
                      <Clock size={14} />
                      <span>{c.claimsUnderReview}</span>
                    </div>
                  )}
                  {claim.status === 'approved' && (
                    <div className="timeline-step completed">
                      <ShieldAlert size={14} />
                      <span>{c.claimsApproved}</span>
                    </div>
                  )}
                  {claim.status === 'settled' && (
                    <div className="timeline-step completed">
                      <IndianRupee size={14} />
                      <span>{c.claimsSettled}</span>
                    </div>
                  )}
                  {claim.status === 'rejected' && (
                    <div className="timeline-step completed">
                      <ShieldAlert size={14} />
                      <span>{c.claimsRejected}</span>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2>{c.claimsHowTo}</h2>
        <ol>
          <li>{c.claimsStep1}</li>
          <li>{c.claimsStep2}</li>
          <li>{c.claimsStep3}</li>
          <li>{c.claimsStep4}</li>
        </ol>
        <p className="muted">{c.claimsDisclaimer}</p>
      </section>
    </Wrapper>
  );
}
