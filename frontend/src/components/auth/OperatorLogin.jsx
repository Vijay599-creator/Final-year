import React, { useState } from 'react';
import { Fingerprint, Lock, AlertCircle, Building, Eye, EyeOff } from 'lucide-react';
import PasskeyButton from './PasskeyButton';
import FallbackBanner from './FallbackBanner';
import { useWebAuthn } from '../../hooks/useWebAuthn';
import { useAuth } from '../../hooks/useAuth';
import api from '../../services/api';

export default function OperatorLogin() {
  const { loginSuccess } = useAuth();
  const { supported, loginWithPasskey } = useWebAuthn();

  const [activeTab, setActiveTab] = useState('passkey'); // 'passkey' | 'password'
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [stateCode, setStateCode] = useState('MH');
  const [loading, setLoading] = useState(false);
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [error, setError] = useState(null);

  // Trigger Operator Passkey Login
  const handlePasskeyAuth = async () => {
    setError(null);
    setPasskeyLoading(true);
    try {
      await loginWithPasskey(null, 'staff');
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Passkey verification failed.');
    } finally {
      setPasskeyLoading(false);
    }
  };

  // Standard Password Login
  const handlePasswordLogin = async (e) => {
    e.preventDefault();
    if (!identifier || !password) {
      setError('Please provide your operator username and password.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const res = await api.post('/auth/login', { identifier, password });
      loginSuccess(res.data.user);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to complete sign-in. Please verify your credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      {/* Tab Switcher */}
      <div className="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'passkey'}
          className={`auth-tab ${activeTab === 'passkey' ? 'active' : ''}`}
          onClick={() => { setActiveTab('passkey'); setError(null); }}
        >
          <Fingerprint size={18} />
          <span>Operator Passkey</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'password'}
          className={`auth-tab ${activeTab === 'password' ? 'active' : ''}`}
          onClick={() => { setActiveTab('password'); setError(null); }}
        >
          <Lock size={18} />
          <span>Username & Password</span>
        </button>
      </div>

      {/* Error / Alert */}
      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* ----------------- TAB 1: OPERATOR PASSKEY ----------------- */}
      {activeTab === 'passkey' && (
        <div>
          <div className="passkey-callout">
            <div className="passkey-callout-icon">
              <Fingerprint size={28} />
            </div>
            <h4 className="passkey-callout-title">Secure Operator Biometric / FIDO2 Access</h4>
            <p className="passkey-callout-text">
              Hospital kiosk operators, verified doctors, and district admins can log in seamlessly with enrolled security keys or Windows Hello / Touch ID.
            </p>
            <div className="fido-badge-row">
              <span>🛡️ Phishing-Resistant Authentication</span>
              <span>•</span>
              <span>🔒 Zero-Password Exposure</span>
            </div>
          </div>

          <PasskeyButton
            onClick={handlePasskeyAuth}
            loading={passkeyLoading}
            disabled={!supported && !passkeyLoading}
            text="Sign in with Operator Passkey"
          />

          {!supported && (
            <p style={{ fontSize: '0.8rem', color: 'var(--gov-red)', marginTop: '0.75rem', textAlign: 'center' }}>
              Passkeys are unavailable on this device. Please use username & password below.
            </p>
          )}

          <FallbackBanner
            currentMethod="passkey"
            onSwitchMethod={() => setActiveTab('password')}
          />
        </div>
      )}

      {/* ----------------- TAB 2: USERNAME & PASSWORD ----------------- */}
      {activeTab === 'password' && (
        <form onSubmit={handlePasswordLogin}>
          <div className="form-group">
            <label className="form-label" htmlFor="operator-id">
              <span>Operator ID / Kiosk Username / Official Email</span>
            </label>
            <input
              id="operator-id"
              type="text"
              className="form-input"
              placeholder="e.g. hosp_op_mh01 or admin@pmjay.gov.in"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              disabled={loading}
              required
              autoComplete="username"
            />
            <span className="form-helper">
              Enter your assigned operator ID, username, or official email address.
            </span>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="operator-password">
              <span>Password</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="operator-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter your secure password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                required
                autoComplete="current-password"
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                style={{
                  position: 'absolute',
                  right: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--text-muted)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                }}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="operator-state">
              <span>State / UT Portal Gateway</span>
            </label>
            <select
              id="operator-state"
              className="form-input"
              value={stateCode}
              onChange={(e) => setStateCode(e.target.value)}
              disabled={loading}
            >
              <option value="MH">Maharashtra (MH - SHA)</option>
              <option value="UP">Uttar Pradesh (UP - SHA)</option>
              <option value="GJ">Gujarat (GJ - SHA)</option>
              <option value="DL">Delhi (NHA Central)</option>
              <option value="KA">Karnataka (KA - SHA)</option>
              <option value="TN">Tamil Nadu (TN - SHA)</option>
            </select>
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Authenticating Operator...' : 'Sign In to Hospital Portal'}
          </button>

          <FallbackBanner
            currentMethod="password"
            onSwitchMethod={() => setActiveTab('passkey')}
          />
        </form>
      )}
    </div>
  );
}
