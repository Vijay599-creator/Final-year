import { useState, type FormEvent } from 'react';
import { ArrowRight, Building2, CircleUserRound, KeyRound, ShieldCheck } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Link } from 'react-router-dom';
import { api, unified, type Challenge, type Method, type Session } from './api';
import { CaptchaField } from './CaptchaField';
import { LinkedSignIn } from './SecureTrust';

const identitySchema = z.object({ identifier: z.string().trim().regex(/^(?:[6-9][0-9]{9}|demo-[a-z]+)$/, {
  message: 'Enter a ten-digit demo mobile number or select a demo account.',
}) });
type IdentityFields = z.infer<typeof identitySchema>;
type Portal = 'BENEFICIARY' | 'OPERATOR';
const methodNames: Record<Method, string> = {
  PASSWORD: 'Password', MOBILE_OTP: 'Mobile OTP', IDENTITY_OTP: 'Synthetic identity OTP',
};
const staffAccounts = [
  ['demo-operator', 'PMAM operator'], ['demo-isa', 'ISA reviewer'],
  ['demo-sha', 'SHA reviewer'], ['demo-agency', 'Agency operator'], ['demo-multi', 'Multi-role operator'],
];

export function Login({ session, sessionError, retrySession, onLogin }: {
  session: Session | null;
  sessionError: string;
  retrySession: () => void;
  onLogin: () => void;
}) {
  const [portal, setPortal] = useState<Portal>('BENEFICIARY');
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [answer, setAnswer] = useState('');
  const [captcha, setCaptcha] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { register, handleSubmit, watch, setValue, reset, formState: { errors } } = useForm<IdentityFields>({
    resolver: zodResolver(identitySchema), defaultValues: { identifier: '' },
  });
  const identifier = watch('identifier');
  const validIdentity = portal === 'BENEFICIARY' ? /^[6-9][0-9]{9}$/.test(identifier.trim())
    : identitySchema.safeParse({ identifier }).success;

  function changePortal(next: Portal) {
    setPortal(next);
    reset({ identifier: '' });
    clearChallenge();
  }

  function clearChallenge() {
    setChallenge(null);
    setAnswer('');
    setCaptcha('');
    setError('');
  }

  async function verifyIdentity(fields: IdentityFields, method?: Method) {
    if (!session) return;
    clearChallenge();
    setBusy(true);
    try {
      const result = await api<Challenge>('/auth/challenges', session.csrfToken, {
        portal, identifier: fields.identifier, method,
      });
      setChallenge(result);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function signIn(event: FormEvent) {
    event.preventDefault();
    if (!session || !challenge || busy) return;
    setError('');
    setBusy(true);
    try {
      await api('/auth/verify', session.csrfToken, {
        challengeId: challenge.challengeId, answer, captcha,
      });
      onLogin();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sign-in-layout">
      <section className="intro" aria-labelledby="intro-title">
        <div className="intro-copy">
          <p className="eyebrow">Beneficiary Identification System</p>
          <h1 id="intro-title">BIS Workflow<br />Lab<span>.</span></h1>
          <p>Explore PM-JAY beneficiary and staff sign-in using demonstration accounts and synthetic records.</p>
        </div>
        <div className="demo-card">
          <div className="demo-card-top"><ShieldCheck size={22} /><span>Demonstration record</span></div>
          <div className="demo-person"><div className="demo-avatar"><CircleUserRound size={31} /></div>
            <div><strong>Asha Demo</strong><br /><span>Beneficiary · Sample family</span></div>
          </div>
          <div className="demo-card-footer"><span>FAMILY ID</span><strong>DEMO-FAM-001</strong></div>
        </div>
      </section>

      <section className="auth-card" aria-labelledby="auth-title">
        <h2 id="auth-title">Sign in</h2>
        {!session ? (
          sessionError ? (
            <div>
              <p role="alert" className="error">Sign-in is unavailable. {sessionError}</p>
              <button type="button" className="outline" onClick={retrySession}>Try again</button>
            </div>
          ) : <p role="status" className="muted">Connecting to the sign-in service…</p>
        ) : <>
          <p className="muted auth-description">Choose the workspace you want to open.</p>
          <div className="role-options" aria-label="Sign-in portal">
            <button type="button" aria-pressed={portal === 'BENEFICIARY'} disabled={busy}
              onClick={() => changePortal('BENEFICIARY')}><CircleUserRound size={18} /> Beneficiary</button>
            <button type="button" aria-pressed={portal === 'OPERATOR'} disabled={busy}
              onClick={() => changePortal('OPERATOR')}><Building2 size={18} /> Operator</button>
          </div>
          {unified && <LinkedSignIn key={portal} portal={portal} onLogin={onLogin} />}
          <form onSubmit={handleSubmit(fields => verifyIdentity(fields))}>
            <label htmlFor="identifier">{portal === 'BENEFICIARY' ? 'Demo mobile number' : 'Demo mobile number or user ID'}</label>
            <div className="input-action">
              <input id="identifier" {...register('identifier', { onChange: clearChallenge })} autoComplete="off"
                placeholder={portal === 'BENEFICIARY' ? '10-digit number' : 'demo-operator'}
                inputMode={portal === 'BENEFICIARY' ? 'numeric' : 'text'} disabled={busy} />
              <button className="outline" disabled={busy || !validIdentity}>Verify</button>
            </div>
            {errors.identifier && <p role="alert" className="error">{errors.identifier.message}</p>}
            {portal === 'BENEFICIARY' ? (
              <button type="button" className="text-button" disabled={busy}
                onClick={() => { clearChallenge(); setValue('identifier', '9000000001'); }}>
                Use sample beneficiary number
              </button>
            ) : (
              <label className="fixture-select">Or select a demo account
                <select value={staffAccounts.some(([name]) => name === identifier) ? identifier : ''} disabled={busy}
                  onChange={event => { clearChallenge(); setValue('identifier', event.target.value); }}>
                  <option value="">Choose an account</option>
                  {staffAccounts.map(([name, label]) => <option key={name} value={name}>{label}</option>)}
                </select>
              </label>
            )}
          </form>
          {challenge && (
            <form className="challenge-form" onSubmit={signIn}>
              <label htmlFor="method">Authentication method</label>
              <select id="method" value={challenge.method} disabled={busy || challenge.methods.length === 1}
                onChange={event => void verifyIdentity({ identifier }, event.target.value as Method)}>
                {challenge.methods.map(method => <option key={method} value={method}>{methodNames[method]}</option>)}
              </select>
              <label htmlFor="answer">{challenge.method === 'PASSWORD' ? 'Demo password' : 'Demo OTP'}</label>
              <input id="answer" value={answer} onChange={event => setAnswer(event.target.value)}
                type={challenge.method === 'PASSWORD' ? 'password' : 'text'} maxLength={challenge.method === 'PASSWORD' ? 72 : 6}
                inputMode={challenge.method === 'PASSWORD' ? 'text' : 'numeric'} required />
              {challenge.demoCode ? <p className="field-note">Simulated code <strong>{challenge.demoCode}</strong></p>
                : <p className="field-note">Sample password <strong>BisDemoPassword!</strong></p>}
              <CaptchaField digits={challenge.captcha} value={captcha} onChange={setCaptcha} busy={busy}
                onRefresh={() => void verifyIdentity({ identifier }, challenge.method)} />
              <button className="primary" disabled={busy || !/^[A-Z0-9]{5}$/.test(captcha) ||
                (challenge.method === 'PASSWORD' ? !answer : !/^\d{6}$/.test(answer))}>
                {busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={17} />
              </button>
            </form>
          )}
          {error && <p role="alert" className="error">{error}</p>}
          {busy && !challenge && <p role="status" className="field-note">Starting verification…</p>}
          {portal === 'OPERATOR' && <div className="alternate-sign-in">
            <Link className="help-link" to="/sign-in/csc"><Building2 size={16} /> CSC sign-in</Link>
          </div>}
          <p className="privacy-note"><KeyRound size={15} /> Use the sample accounts provided here.</p>
        </>}
      </section>
    </div>
  );
}
