import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ContactRound } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api, type Session } from './api';
import { DemoCard } from './DemoCard';
import { IdentityComparison, type Identity } from './IdentityComparison';
import { caseStatus } from './caseStatus';

const methods = {
  OTP: 'Identity OTP',
  FINGERPRINT: 'Fingerprint simulation',
  IRIS: 'Iris simulation',
  FACE: 'Face simulation',
};
type Method = keyof typeof methods;
type RequestDetails = {
  reference: string;
  status: string;
  score: number;
  autoApprovalThreshold: number;
  cardReference: string | null;
  cardStatus: string | null;
};
type MemberView = {
  member: {
    familyReference: string;
    relationship: string;
    district: string;
    locationType: string;
    locality: string;
    source: Identity;
    identity: Identity;
  };
  request: RequestDetails | null;
  autoApprovalThreshold: number;
};
type VerificationChallenge = { challengeId: string; demoCode: string | null; operatorCode: string | null };

export function BeneficiaryEkyc({ session }: { session: Session }) {
  const { memberId } = useParams();
  if (!memberId || !/^\d+$/.test(memberId)) {
    return <section className="workspace-card"><h1>Family member unavailable</h1>
      <Link className="help-link" to="/">Back to workspace</Link>
    </section>;
  }
  return <MemberEkyc key={memberId} session={session} endpoint={'/ekyc/members/' + memberId} />;
}

function MemberEkyc({ session, endpoint }: { session: Session; endpoint: string }) {
  const [view, setView] = useState<MemberView | null>(null);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<Method>('OTP');
  const [challenge, setChallenge] = useState<VerificationChallenge | null>(null);
  const [code, setCode] = useState('');
  const [operatorCode, setOperatorCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [verified, setVerified] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [useSamplePortrait, setUseSamplePortrait] = useState(false);

  useEffect(() => {
    const load = { active: true };
    api<MemberView>(endpoint).then(result => {
      if (load.active) setView(result);
    }).catch((err: Error) => {
      if (load.active) setError(err.message);
    });
    return () => { load.active = false; };
  }, [endpoint, retry]);

  async function start() {
    setBusy(true);
    setError('');
    setVerified(false);
    setChallenge(null);
    setCode('');
    setOperatorCode('');
    setConfirmSample(false);
    try {
      setChallenge(await api<VerificationChallenge>(endpoint + '/challenge', session.csrfToken, { method }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || busy) return;
    setBusy(true);
    setError('');
    try {
      await api(endpoint + '/verify', session.csrfToken, {
        challengeId: challenge.challengeId, code: code || null, operatorCode: operatorCode || null, confirmSample,
      });
      setVerified(true);
      setCode('');
      setOperatorCode('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || !view || busy) return;
    setBusy(true);
    setError('');
    try {
      const request = await api<RequestDetails>(endpoint + '/submit', session.csrfToken, {
        challengeId: challenge.challengeId, pinCode, consent, useSamplePortrait,
      });
      setView({ ...view, request });
      setChallenge(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const identityReady = method === 'OTP' ? /^\d{6}$/.test(code) : confirmSample;
  const operatorReady = !challenge?.operatorCode || /^\d{6}$/.test(operatorCode);
  const back = session.user?.role === 'BENEFICIARY' ? '/beneficiary/search' : '/operator/families';

  return (
    <section className="workspace-card member-ekyc">
      <Link className="help-link back" to={back}><ArrowLeft size={17} /> Back to family search</Link>
      <h1>Beneficiary e-KYC</h1>
      {error && <p role="alert" className="error">{error}</p>}
      {!view && !error && <p role="status">Loading family member…</p>}
      {error && <button className="text-button" disabled={busy} onClick={() => { setError(''); setRetry(retry + 1); }}>Refresh status</button>}
      {view && <>
        <p className="muted">{view.member.source.name} · {view.member.familyReference}</p>
        {view.request ? <section className="case-section">
          <div className="case-outcome" aria-live="polite">
            <div>
              <p className="eyebrow">Request status</p>
              <h2>{caseStatus(view.request.status)}</h2>
              <p className="case-reference">{view.request.reference}</p>
            </div>
            <div className="score"><strong>{view.request.score}%</strong><span>Match score</span></div>
          </div>
          <p className="field-note">Automatic approval requires a score above {view.request.autoApprovalThreshold}%.</p>
          {view.request.cardStatus === 'DEACTIVATED' && <p className="case-outcome"><strong>Demo card deactivated</strong></p>}
          {view.request.cardStatus && <DemoCard key={endpoint} endpoint={endpoint} reference={view.request.cardReference}
            name={view.member.identity.name} familyReference={view.member.familyReference} csrfToken={session.csrfToken} />}
        </section> : <>
          <section className="case-section" aria-labelledby="identity-proof">
            <h2 id="identity-proof">Verify the demo identity</h2>
            <label className="method-label" htmlFor="ekyc-method">Verification method</label>
            <select id="ekyc-method" value={method} disabled={busy} onChange={event => {
              setMethod(event.target.value as Method);
              setChallenge(null);
              setVerified(false);
              setError('');
            }}>
              {Object.entries(methods).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <button className="outline" disabled={busy} onClick={() => void start()}>
              {challenge ? 'Start new identity check' : 'Start identity check'}
            </button>
            {verified && <p className="verified field-note" role="status">Demo identity verified.</p>}
            {challenge && !verified && <form className="case-form" onSubmit={verify}>
              {method === 'OTP' ? <>
                <label htmlFor="identity-otp">Identity OTP</label>
                <input id="identity-otp" value={code} onChange={event => setCode(event.target.value)}
                  maxLength={6} inputMode="numeric" autoComplete="off" disabled={busy} required />
                <p className="field-note">Simulated identity code <strong>{challenge.demoCode}</strong></p>
              </> : <label className="check-field">
                <input type="checkbox" checked={confirmSample} onChange={event => setConfirmSample(event.target.checked)} />
                Confirm the simulated {method.toLowerCase()} check
              </label>}
              {challenge.operatorCode && <>
                <label htmlFor="staff-otp">Operator OTP</label>
                <input id="staff-otp" value={operatorCode} onChange={event => setOperatorCode(event.target.value)}
                  maxLength={6} inputMode="numeric" autoComplete="off" disabled={busy} required />
                <p className="field-note">Simulated operator code <strong>{challenge.operatorCode}</strong></p>
              </>}
              <button className="primary" disabled={busy || !identityReady || !operatorReady}>Verify identity</button>
            </form>}
          </section>
          {verified && <section className="case-section" aria-labelledby="review-details">
            <h2 id="review-details">Review beneficiary details</h2>
            <IdentityComparison source={view.member.source} verified={view.member.identity} />
            <p className="field-note">{view.member.relationship} · {view.member.locationType} · {view.member.locality}, {view.member.district}</p>
            <form className="case-form" onSubmit={submit}>
              <label htmlFor="demo-pin">Demo PIN code</label>
              <input id="demo-pin" value={pinCode} onChange={event => setPinCode(event.target.value)}
                inputMode="numeric" maxLength={6} placeholder="122001" disabled={busy} required />
              <label className="check-field sample-portrait">
                <input type="checkbox" checked={useSamplePortrait} onChange={event => setUseSamplePortrait(event.target.checked)} />
                <ContactRound size={20} aria-hidden="true" /> Use the sample portrait
              </label>
              <label className="check-field">
                <input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} />
                I consent to this demo e-KYC submission.
              </label>
              <button className="primary" disabled={busy || !/^\d{6}$/.test(pinCode) || !consent || !useSamplePortrait}>
                Submit e-KYC
              </button>
            </form>
          </section>}
        </>}
      </>}
      {busy && <p role="status" className="field-note">Working…</p>}
    </section>
  );
}

