import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, LogOut, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, unified, type Session, type User } from './api';
import { VerifyCardQr } from './WorkflowQr';
import { SecurityAlerts } from './WorkflowSecurity';
import { FamilySearch } from './FamilySearch';

type Verification = { identityReference: string; verifiedAt: string | null };
type Challenge = { challengeId: string; demoCode: string; expiresAt: string };

export function OperatorWorkspace({ session, user, search, signingOut, onLogout, logoutError }: {
  session: Session;
  user: User;
  search: boolean;
  signingOut: boolean;
  onLogout: () => void;
  logoutError: string;
}) {
  const [verification, setVerification] = useState<Verification | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    api<Verification>('/operator/verification').then(status => {
      if (active) setVerification(status);
    }).catch(err => {
      if (active) setError(err.message);
    });
    return () => { active = false; };
  }, [user.accountId, retry]);

  async function sendCode() {
    setBusy(true);
    setError('');
    setCode('');
    try {
      const result = await api<Challenge>('/operator/verification/challenge', session.csrfToken, {});
      setChallenge(result);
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
      const result = await api<Verification>('/operator/verification/verify', session.csrfToken, {
        challengeId: challenge.challengeId, code,
      });
      setVerification(result);
      setChallenge(null);
      setCode('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (search && verification?.verifiedAt) return <FamilySearch operator />;

  return (
    <section className="workspace-card operator-workspace">
      <div className="operator-heading">
        <div className="brand-icon"><ShieldCheck size={22} /></div>
        <button className="outline" disabled={signingOut || busy} onClick={onLogout}>
          <LogOut size={17} /> {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      <p className="eyebrow">{user.role === 'CSC' ? 'CSC' : 'PMAM'} operator workspace</p>
      <h1>Welcome, {user.name}</h1>
      {!verification && !error && <p role="status">Checking your verification status…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {logoutError && <p role="alert" className="error">{logoutError}</p>}
      {!verification && error && <button className="outline" onClick={() => { setError(''); setRetry(retry + 1); }}>Try again</button>}
      {verification && <section className="operator-verification" aria-labelledby="operator-verification">
        <h2 id="operator-verification">Operator e-KYC</h2>
        <dl>
          <div><dt>Linked demo identity</dt><dd>{verification.identityReference}</dd></div>
          <div><dt>Verification status</dt><dd aria-live="polite" className={verification.verifiedAt ? 'verified' : ''}>
            {verification.verifiedAt ? 'Verified' : 'Pending'}
          </dd></div>
        </dl>
        {verification.verifiedAt ? (
          <>
            <Link className="outline" to="/operator/families">Proceed to family search <ArrowRight size={17} /></Link>
            {unified && <VerifyCardQr csrfToken={session.csrfToken} />}
          </>
        ) : (
          <>
            <p className="muted">Complete the simulated linked-number check to open family search.</p>
            <button className="outline" onClick={() => void sendCode()} disabled={busy}>
              {challenge ? 'Get new demo code' : 'Send demo OTP'}
            </button>
            {challenge && <form className="challenge-form operator-form" onSubmit={verify}>
              <label htmlFor="operator-otp">Operator e-KYC OTP</label>
              <input id="operator-otp" value={code} onChange={event => setCode(event.target.value)}
                autoComplete="off" inputMode="numeric" maxLength={6} disabled={busy} required />
              <p className="field-note">Simulated code <strong>{challenge.demoCode}</strong></p>
              <button className="primary" disabled={busy || !/^\d{6}$/.test(code)}>Submit verification</button>
            </form>}
          </>
        )}
        {busy && <p role="status" className="field-note">Working…</p>}
      </section>}
      {unified && <SecurityAlerts />}
    </section>
  );
}
