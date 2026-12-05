import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2 } from 'lucide-react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, apiPath, unified } from './api';
import { CaseAudit } from './WorkflowSecurity';
import { caseKinds, caseStatus } from './caseStatus';
import { IdentityComparison, type Identity } from './IdentityComparison';
import type { ReviewSummary } from './ReviewList';

const decisions = {
  APPROVE: 'Approve and issue card',
  RECOMMEND_REJECTION: 'Recommend rejection to SHA',
  REJECT: 'Reject case',
};
const eventLabels: Record<string, string> = {
  EKYC_SUBMITTED: 'Beneficiary e-KYC submitted',
  LINK_SUBMITTED: 'Identity link submitted',
  MEMBER_ADD_SUBMITTED: 'Family addition submitted',
  ISA_APPROVED: 'ISA approved the case',
  ISA_REFERRED: 'ISA referred the case to SHA',
  SHA_APPROVED: 'SHA approved the case',
  SHA_REJECTED: 'SHA rejected the case',
};
const indiaTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata', timeZoneName: 'short',
});
type Decision = keyof typeof decisions;
type Review = {
  details: {
    summary: ReviewSummary;
    source: Identity | null;
    verified: Identity;
    proofMethod: string;
    pinCode: string;
    autoApprovalThreshold: number | null;
    consent: boolean;
    samplePortrait: boolean;
    cardReference: string | null;
    cardStatus: string | null;
    familyChange: {
      identityReference: string;
      birthDate: string;
      relationship: string | null;
      documentType: string | null;
      documentReference: string | null;
      documentDigest: string | null;
    } | null;
  };
  availableDecisions: Decision[];
  history: { type: string; status: string; occurredAt: string; actor: string; remarks: string | null }[];
};

export function CaseReview({ csrfToken }: { csrfToken: string }) {
  const { reference } = useParams();
  const from = useLocation().state?.from === '/review/status' ? '/review/status' : '/review';
  if (!reference || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reference)) {
    return <section className="review-body"><h2>Case unavailable</h2><Link className="help-link" to={from}>Back to search</Link></section>;
  }
  return <ReviewDetails key={reference} reference={reference} from={from} csrfToken={csrfToken} />;
}

function ReviewDetails({ reference, from, csrfToken }: { reference: string; from: string; csrfToken: string }) {
  const endpoint = '/review/cases/' + reference;
  const [view, setView] = useState<Review | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(true);
  const [decision, setDecision] = useState<Decision | ''>('');
  const [comparedRecords, setComparedRecords] = useState(false);
  const [checkedVerification, setCheckedVerification] = useState(false);
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    let active = true;
    api<Review>(endpoint).then(result => {
      if (active) setView(result);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [endpoint, refresh]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!decision || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<Review>(endpoint + '/decision', csrfToken, {
        decision, comparedRecords, checkedVerification, remarks: remarks.trim(),
      });
      setView(result);
      setNotice('Review decision saved.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const details = view?.details;
  const addition = details?.summary.kind === 'FAMILY_ADDITION';
  return (
    <section className="review-body case-review">
      <Link className="help-link" to={from}><ArrowLeft size={17} /> {from.endsWith('/status') ? 'Back to card status' : 'Back to worklist'}</Link>
      {error && <><p className="error" role="alert">{error}</p>
        <button className="text-button" disabled={busy} onClick={() => {
          setBusy(true);
          setError('');
          setView(null);
          setRefresh(current => current + 1);
        }}>Refresh case</button></>}
      {busy && !view && <p role="status">Loading case…</p>}
      {details && view && <>
        <div className="case-outcome">
          <div>
            <h2>{details.summary.memberName}</h2>
            <p className="field-note">{caseKinds[details.summary.kind]}</p>
            <p className="muted">{details.summary.familyReference} · {details.summary.district}, {details.summary.state}</p>
            <p className="case-reference">{reference}</p>
          </div>
          {details.summary.score !== null && <div className="score"><strong>{details.summary.score}%</strong><span>Match score</span></div>}
        </div>
        <p className="review-case-status">{caseStatus(details.summary.status)}</p>
        {details.autoApprovalThreshold !== null && <p className="field-note">
          Automatic approval required a score above {details.autoApprovalThreshold}% at submission.
        </p>}
        {!addition && details.source && <><h3>Source and e-KYC comparison</h3>
          <IdentityComparison source={details.source} verified={details.verified} /></>}
        <dl className="review-metadata">
          <div><dt>Scheme</dt><dd>{details.summary.scheme}</dd></div>
          <div><dt>Verification</dt><dd>{details.proofMethod === 'OTP' ? 'Demo OTP' : details.proofMethod.toLowerCase() + ' simulation'}</dd></div>
          {details.familyChange ? <>
            <div><dt>Synthetic identity</dt><dd>{details.familyChange.identityReference}</dd></div>
            <div><dt>Date of birth</dt><dd>{details.familyChange.birthDate}</dd></div>
            {addition && <>
              <div><dt>Gender</dt><dd>{details.verified.gender}</dd></div>
              <div><dt>Relationship</dt><dd>{details.familyChange.relationship}</dd></div>
              <div><dt>Supporting document</dt><dd>{details.familyChange.documentType === 'BIRTH_RECORD' ? 'Demo birth record' : 'Demo relationship record'}</dd></div>
              <div><dt>Demo document reference</dt><dd>{details.familyChange.documentReference}</dd></div>
            </>}
          </> : <>
            <div><dt>Demo PIN</dt><dd>{details.pinCode}</dd></div>
            <div><dt>Consent and sample portrait</dt><dd>{details.consent && details.samplePortrait ? 'Recorded' : 'Review needed'}</dd></div>
          </>}
        </dl>
        {details.familyChange?.documentDigest && <a className="help-link" href={apiPath(endpoint + '/evidence')} download>
          Download sample supporting document
        </a>}
        {details.cardReference && <div className="review-issued">
          <CheckCircle2 size={18} /><div><strong>Demo card · {details.cardStatus?.toLowerCase()}</strong>
            <p className="case-reference">{details.cardReference}</p></div>
        </div>}
        <div className="review-detail-grid">
          {view.availableDecisions.length > 0 && <section>
            <h3>Record a decision</h3>
            <form className="case-form" onSubmit={submit}>
              <label className="check-field">
                <input type="checkbox" checked={comparedRecords} disabled={busy} onChange={event => setComparedRecords(event.target.checked)} />
                {addition ? 'I reviewed the proposed member details.' : 'I compared the source and verified sample.'}
              </label>
              <label className="check-field">
                <input type="checkbox" checked={checkedVerification} disabled={busy} onChange={event => setCheckedVerification(event.target.checked)} />
                I reviewed the submitted verification details.
              </label>
              <label htmlFor="review-decision">Decision</label>
              <select id="review-decision" value={decision} disabled={busy} required onChange={event => setDecision(event.target.value as Decision)}>
                <option value="">Choose a decision</option>
                {view.availableDecisions.map(value => <option key={value} value={value}>
                  {value === 'APPROVE' && details.familyChange ? 'Approve request' : decisions[value]}
                </option>)}
              </select>
              <label htmlFor="review-remarks">Review remarks</label>
              <textarea id="review-remarks" rows={3} maxLength={500} value={remarks} disabled={busy} required
                onChange={event => setRemarks(event.target.value)} />
              <button className="primary" disabled={busy || !decision || !comparedRecords || !checkedVerification || !remarks.trim()}>
                {busy ? 'Saving decision…' : 'Submit decision'}
              </button>
            </form>
          </section>}
          <section>
            <h3>Case history</h3>
            <ol className="review-history">
              {view.history.map(event => (
                <li key={event.type + event.occurredAt}>
                  <strong>{eventLabels[event.type] ?? caseStatus(event.status)}</strong>
                  <span>{event.actor} · <time dateTime={event.occurredAt}>{indiaTime.format(new Date(event.occurredAt))}</time></span>
                  {event.remarks && <p>{event.remarks}</p>}
                </li>
              ))}
            </ol>
          </section>
          {unified && <CaseAudit key={endpoint} endpoint={endpoint} />}
        </div>
        {notice && <p role="status" className="verified field-note">{notice}</p>}
      </>}
    </section>
  );
}
