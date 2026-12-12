import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, type Challenge, type Session } from './api';
import { CaptchaField } from './CaptchaField';

type CscChallenge = Challenge<'CSC_PASSWORD' | 'CSC_OTP'>;

export function CscSignIn({ session, onLogin }: { session: Session; onLogin: () => void }) {
  const [identifier, setIdentifier] = useState('');
  const [challenge, setChallenge] = useState<CscChallenge | null>(null);
  const [answer, setAnswer] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const otpStep = challenge?.method === 'CSC_OTP';

  function clear() {
    setChallenge(null);
    setAnswer('');
    setCaptcha('');
    setError('');
  }

  async function start() {
    clear();
    setBusy(true);
    try {
      const result = await api<CscChallenge>('/auth/challenges', session.csrfToken, {
        portal: 'CSC', identifier: identifier.trim(),
      });
      setChallenge(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || busy) return;
    setBusy(true);
    setError('');
    const proof = { challengeId: challenge.challengeId, answer, captcha };
    try {
      if (otpStep) {
        await api('/auth/verify', session.csrfToken, proof);
        onLogin();
      } else {
        const next = await api<CscChallenge>('/auth/csc/continue', session.csrfToken, proof);
        setChallenge(next);
        setAnswer('');
        setCaptcha('');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-card compact-sign-in">
      <Link className="help-link back" to="/"><ArrowLeft size={17} /> Back to sign-in</Link>
      <h2>CSC sign-in</h2>
      <p className="muted auth-description">Use the sample account to complete the simulated CSC handoff.</p>
      <form onSubmit={event => { event.preventDefault(); void start(); }}>
        <label htmlFor="csc-username">Demo CSC username</label>
        <div className="input-action">
          <input id="csc-username" value={identifier} onChange={event => { setIdentifier(event.target.value); clear(); }}
            placeholder="demo-csc" autoComplete="off" maxLength={48} disabled={busy} />
          <button className="outline" disabled={busy || !identifier.trim()}>Verify account</button>
        </div>
        <button type="button" className="text-button" disabled={busy} onClick={() => { setIdentifier('demo-csc'); clear(); }}>
          Use sample CSC account
        </button>
      </form>
      {challenge && <form className="challenge-form" onSubmit={submit}>
        <p className="step-label">{otpStep ? '2 of 2 · BIS verification' : '1 of 2 · CSC credentials'}</p>
        <label htmlFor="csc-answer">{otpStep ? 'CSC demo OTP' : 'Demo CSC password'}</label>
        <input key={challenge.method} id="csc-answer" value={answer} onChange={event => setAnswer(event.target.value)}
          type={otpStep ? 'text' : 'password'} inputMode={otpStep ? 'numeric' : 'text'} maxLength={otpStep ? 6 : 72}
          autoComplete="off" disabled={busy} required />
        {otpStep ? <p className="field-note">Simulated code <strong>{challenge.demoCode}</strong></p>
          : <p className="field-note">Sample password <strong>BisDemoPassword!</strong></p>}
        <CaptchaField digits={challenge.captcha} value={captcha} onChange={setCaptcha} busy={busy}
          onRefresh={otpStep ? undefined : () => void start()} />
        <button className="primary" disabled={busy || !/^[A-Z0-9]{5}$/.test(captcha) || (otpStep ? !/^\d{6}$/.test(answer) : !answer)}>
          {otpStep ? 'Verify CSC OTP' : 'Continue to BIS verification'} <ArrowRight size={17} />
        </button>
      </form>}
      {error && <p role="alert" className="error">{error}</p>}
      {busy && <p role="status" className="field-note">Checking verification…</p>}
    </section>
  );
}
