import React, { useEffect, useState } from 'react';
import { Fingerprint, MessageSquare, AlertCircle, LockKeyhole } from 'lucide-react';
import PasskeyButton from './PasskeyButton';
import OtpInput from './OtpInput';
import { useWebAuthn } from '../../hooks/useWebAuthn';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';

const methods = [
  ['passkey', Fingerprint, 'Passkey'],
  ['otp', MessageSquare, 'SMS code'],
  ['password', LockKeyhole, 'Password'],
];

function mobileNumber(value) {
  let digits = value.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

export default function BeneficiaryLogin() {
  const { loginSuccess } = useAuth();
  const { supported, loginWithPasskey } = useWebAuthn();
  const [method, setMethod] = useState('passkey');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otp, setOtp] = useState('');
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const mobile = phone.trim() && mobileNumber(phone);

  useEffect(() => {
    if (!cooldownUntil) return;
    const timer = window.setTimeout(() => setCooldownUntil(0), Math.max(0, cooldownUntil - Date.now()));
    return () => window.clearTimeout(timer);
  }, [cooldownUntil]);

  function chooseMethod(next) {
    setMethod(next);
    setError(null);
    setNotice(null);
    setPassword('');
  }

  async function signInWithPasskey() {
    setError(null);
    setLoading(true);
    try {
      await loginWithPasskey(null, 'beneficiary');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Unable to verify your passkey.');
    } finally {
      setLoading(false);
    }
  }

  async function requestCode() {
    setOtp('');
    const { data } = await api.post('/auth/otp/request', { phone: mobile });
    setOtpSent(true);
    setCooldownUntil(Date.now() + (data.resendAfterSeconds ?? 60) * 1000);
    setNotice(data.message || 'Request received. A code can only be sent to an eligible registered mobile number.');
  }

  async function submit(event, resend = false) {
    event.preventDefault();
    if (!mobile || loading) return;
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (method === 'otp' && (!otpSent || resend)) {
        await requestCode();
      } else {
        const passwordMode = method === 'password';
        const path = passwordMode ? '/auth/beneficiary/password' : '/auth/otp/verify';
        const { data } = await api.post(path, passwordMode ? { phone: mobile, password } : { phone: mobile, otp });
        loginSuccess(data.user);
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to complete sign-in. Check your connection and try again.');
    } finally {
      setLoading(false);
      if (method === 'password') setPassword('');
    }
  }

  return (
    <div>
      <div className="auth-tabs" role="tablist" aria-label="Beneficiary sign-in method">
        {methods.map(([id, Icon, label]) => (
          <button key={id} type="button" role="tab" aria-selected={method === id} disabled={loading}
            className={`auth-tab ${method === id ? 'active' : ''}`} onClick={() => chooseMethod(id)}>
            <Icon size={17} /> <span>{label}</span>
          </button>
        ))}
      </div>

      {error && <div className="alert alert-error" role="alert"><AlertCircle size={18} /><span>{error}</span></div>}
      {notice && !error && <div className="alert alert-info" role="status">{notice}</div>}

      {method === 'passkey' ? (
        <>
          <div className="passkey-callout">
            <div className="passkey-callout-icon"><Fingerprint size={28} /></div>
            <h4 className="passkey-callout-title">Sign in with your saved passkey</h4>
            <p className="passkey-callout-text">
              Use a passkey created for this website. If this is your first time using a passkey here,
              sign in with your account password and add one in Passkey settings.
            </p>
          </div>
          <PasskeyButton onClick={signInWithPasskey} loading={loading} disabled={!supported && !loading}
            text="Continue with Passkey" />
          {!supported && <p className="form-helper">Passkeys require a supported browser and HTTPS, or localhost during development.</p>}
        </>
      ) : (
        <form onSubmit={submit}>
          <div className="form-group">
            <label className="form-label" htmlFor="beneficiary-phone">Registered mobile number</label>
            <input id="beneficiary-phone" type="tel" className="form-input" value={phone}
              onChange={(event) => setPhone(event.target.value)} placeholder="10-digit number or +91"
              disabled={loading || (method === 'otp' && otpSent)} autoComplete="tel" maxLength={18} required />
          </div>

          {method === 'password' && (
            <div className="form-group">
              <label className="form-label" htmlFor="beneficiary-password">Account password</label>
              <input id="beneficiary-password" type="password" className="form-input" value={password}
                onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required />
            </div>
          )}

          {method === 'otp' && otpSent && (
            <div className="form-group" style={{ textAlign: 'center' }}>
              <p className="form-label" style={{ justifyContent: 'center' }}>Enter the 6-digit SMS code</p>
              <OtpInput value={otp} onChange={setOtp} disabled={loading} />
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block"
            disabled={loading || !mobile || (method === 'password' && !password) || (method === 'otp' && otpSent && otp.length !== 6)}>
            {loading ? 'Working…' : method === 'password' ? 'Sign in with password' : otpSent ? 'Verify SMS code' : 'Request SMS code'}
          </button>

          {method === 'otp' && otpSent && (
            <div style={{ display: 'flex', justifyContent: 'center', gap: '0.5rem', marginTop: '0.75rem', flexWrap: 'wrap' }}>
              <button type="button" className="btn btn-secondary" disabled={loading || Boolean(cooldownUntil)}
                onClick={(event) => submit(event, true)}>
                {cooldownUntil ? 'Resend available after one minute' : 'Resend code'}
              </button>
              <button type="button" className="btn btn-secondary" disabled={loading}
                onClick={() => { setOtpSent(false); setOtp(''); setNotice(null); setError(null); }}>
                Change mobile number
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
