import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Paperclip } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, apiPath, type Session } from './api';
import { caseStatus } from './caseStatus';

type ChangeKind = 'IDENTITY_LINK' | 'FAMILY_ADDITION';
type Candidate = { identityReference: string; name: string; gender: string; birthDate: string };
type Progress = { reference: string; status: string; name: string; identityReference: string; score: number | null };
type Records = {
  target: { familyReference: string; memberName: string | null; linkedIdentityReference: string | null; eligible: boolean };
  candidates: Candidate[];
  requests: Progress[];
};
type Proof = { challengeId: string; demoCode: string | null; operatorCode: string };
const fixtureUrl = apiPath('/operator/family-changes/evidence');

export function FamilyChanges({ session }: { session: Session }) {
  const { kind, targetId } = useParams();
  if ((kind !== 'IDENTITY_LINK' && kind !== 'FAMILY_ADDITION') || !targetId || !/^\d+$/.test(targetId)) {
    return <section className="workspace-card"><h1>Record unavailable</h1>
      <Link className="help-link" to="/operator/families">Back to family search</Link></section>;
  }
  return <ChangeForm key={kind + targetId} kind={kind} targetId={targetId} csrfToken={session.csrfToken} />;
}

function ChangeForm({ kind, targetId, csrfToken }: { kind: ChangeKind; targetId: string; csrfToken: string }) {
  const endpoint = '/operator/family-changes/' + kind + '/' + targetId;
  const addition = kind === 'FAMILY_ADDITION';
  const [view, setView] = useState<Records | null>(null);
  const [candidateReference, setCandidate] = useState('');
  const [method, setMethod] = useState('OTP');
  const [proof, setProof] = useState<Proof | null>(null);
  const [identityCode, setIdentityCode] = useState('');
  const [operatorCode, setOperatorCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [verified, setVerified] = useState(false);
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const candidate = view?.candidates.find(item => item.identityReference === candidateReference);

  useEffect(() => {
    let active = true;
    api<Records>(endpoint).then(result => {
      if (active) setView(result);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, [endpoint]);

  function clearVerification() {
    setProof(null);
    setVerified(false);
    setIdentityCode('');
    setOperatorCode('');
    setConfirmSample(false);
    setConsent(false);
    setFile(null);
    setError('');
  }

  async function start() {
    clearVerification();
    setBusy(true);
    try {
      setProof(await api<Proof>(endpoint + '/challenge', csrfToken, { identityReference: candidateReference, method }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(endpoint + '/verify', csrfToken, {
        challengeId: proof.challengeId, identityCode: identityCode || null, operatorCode, confirmSample,
      });
      setVerified(true);
      setIdentityCode('');
      setOperatorCode('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof || !view || busy) return;
    setBusy(true);
    setError('');
    try {
      let payload: unknown = { challengeId: proof.challengeId, consent };
      if (addition) {
        if (!file) return;
        const values = new FormData(event.currentTarget);
        const upload = new FormData();
        upload.set('submission', new Blob([JSON.stringify({
          challengeId: proof.challengeId, consent, relationship: values.get('relationship'),
          documentType: values.get('documentType'), documentReference: values.get('documentReference'),
        })], { type: 'application/json' }));
        upload.set('evidence', file);
        payload = upload;
      }
      const saved = await api<Progress>(endpoint + '/submit', csrfToken, payload);
      setView({ ...view, requests: [saved, ...view.requests], candidates: view.candidates.filter(item => item.identityReference !== candidateReference) });
      setCandidate('');
      clearVerification();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const proofReady = /^\d{6}$/.test(operatorCode) && (method === 'OTP' ? /^\d{6}$/.test(identityCode) : confirmSample);
  return (
    <section className="workspace-card member-ekyc">
      <Link className="help-link back" to="/operator/families"><ArrowLeft size={17} /> Back to family search</Link>
      <h1>{addition ? 'Add family member' : 'Link demo identity'}</h1>
      {error && <p role="alert" className="error">{error}</p>}
      {!view && !error && <p role="status">Loading family record…</p>}
      {view && <>
        <p className="muted">{view.target.familyReference}{view.target.memberName ? ' · ' + view.target.memberName : ''}</p>
        {view.target.linkedIdentityReference && <p className="verified">Linked identity {view.target.linkedIdentityReference}</p>}
        {!view.target.eligible && <p className="field-note">This request requires an active demo card in the applicable record.</p>}
        {view.candidates.length > 0 ? <section className="case-section">
          <h2>Dual verification</h2>
          <label className="method-label" htmlFor="family-change-identity">Synthetic identity</label>
          <select id="family-change-identity" value={candidateReference} disabled={busy} onChange={event => {
            setCandidate(event.target.value); clearVerification();
          }}>
            <option value="">Choose a sample identity</option>
            {view.candidates.map(item => <option key={item.identityReference} value={item.identityReference}>
              {item.name} · {item.identityReference}
            </option>)}
          </select>
          <label className="method-label" htmlFor="family-change-method">Verification method</label>
          <select id="family-change-method" value={method} disabled={busy} onChange={event => { setMethod(event.target.value); clearVerification(); }}>
            <option value="OTP">Identity OTP</option>
            <option value="FINGERPRINT">Fingerprint simulation</option>
            <option value="IRIS">Iris simulation</option>
          </select>
          <div><button className="outline" disabled={busy || !candidate} onClick={() => void start()}>
            {proof ? 'Start new verification' : 'Start verification'}
          </button></div>
          {proof && !verified && <form className="case-form" onSubmit={verify}>
            {proof.demoCode ? <>
              <label htmlFor="change-identity-otp">Identity OTP</label>
              <input id="change-identity-otp" value={identityCode} onChange={event => setIdentityCode(event.target.value)}
                inputMode="numeric" autoComplete="off" maxLength={6} disabled={busy} required />
              <p className="field-note">Simulated identity code <strong>{proof.demoCode}</strong></p>
            </> : <label className="check-field">
              <input type="checkbox" checked={confirmSample} onChange={event => setConfirmSample(event.target.checked)} />
              Confirm the simulated {method.toLowerCase()} check
            </label>}
            <label htmlFor="change-operator-otp">Operator OTP</label>
            <input id="change-operator-otp" value={operatorCode} onChange={event => setOperatorCode(event.target.value)}
              inputMode="numeric" autoComplete="off" maxLength={6} disabled={busy} required />
            <p className="field-note">Simulated operator code <strong>{proof.operatorCode}</strong></p>
            <button className="primary" disabled={busy || !proofReady}>Verify both parties</button>
          </form>}
        </section> : !view.requests.length && view.target.eligible && <p className="field-note">No sample identities are available for this record.</p>}
        {verified && candidate && <section className="case-section">
          <h2>Review the verified sample</h2>
          <dl className="review-metadata">
            <div><dt>Name</dt><dd>{candidate.name}</dd></div>
            <div><dt>Gender</dt><dd>{candidate.gender}</dd></div>
            <div><dt>Date of birth</dt><dd>{candidate.birthDate}</dd></div>
          </dl>
          <form className="case-form" onSubmit={submit}>
            {addition && <>
              <label htmlFor="change-relationship">Relationship to the family</label>
              <select id="change-relationship" name="relationship" required>
                <option value="CHILD">Child</option><option value="SIBLING">Sibling</option><option value="PARENT">Parent</option>
                <option value="SPOUSE">Spouse</option><option value="OTHER">Other</option>
              </select>
              <label htmlFor="change-document-type">Document type</label>
              <select id="change-document-type" name="documentType" required>
                <option value="BIRTH_RECORD">Demo birth record</option><option value="RELATIONSHIP_RECORD">Demo relationship record</option>
              </select>
              <label htmlFor="change-document-ref">Demo document reference</label>
              <input id="change-document-ref" name="documentReference" defaultValue="DEMO-DOC-001"
                pattern="DEMO-DOC-[A-Z0-9]{1,16}" maxLength={25} required />
              <a className="help-link" href={fixtureUrl} download><Paperclip size={16} /> Get sample supporting document</a>
              <label htmlFor="change-document">Attach sample supporting document</label>
              <input id="change-document" type="file" accept=".txt,text/plain" onChange={event => setFile(event.target.files?.[0] ?? null)} required />
            </>}
            <label className="check-field">
              <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
              I consent to submitting this synthetic request.
            </label>
            <button className="primary" disabled={busy || !consent || (addition && !file)}>Submit for ISA review</button>
          </form>
        </section>}
        {view.requests.length > 0 && <section className="case-section" aria-live="polite">
          <h2>Submitted requests</h2>
          {view.requests.map(request => <div className="case-outcome family-change-status" key={request.reference}>
            <div><strong>{request.name} · {request.identityReference}</strong><p>{caseStatus(request.status)}</p>
              <p className="case-reference">{request.reference}</p></div>
            {request.score !== null && <div className="score"><strong>{request.score}%</strong><span>Match score</span></div>}
          </div>)}
        </section>}
      </>}
      {busy && <p className="field-note" role="status">Working…</p>}
    </section>
  );
}
