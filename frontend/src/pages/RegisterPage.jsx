import React, { useState } from 'react';
import { useAuth } from '../hooks/useAuth';
import api from '../services/api';
import {
  User,
  Phone,
  Lock,
  Eye,
  EyeOff,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  KeyRound,
  FileCheck2,
  ArrowRight
} from 'lucide-react';

export default function RegisterPage({ onSwitchToLogin }) {
  const { loginSuccess } = useAuth();

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [abhaId, setAbhaId] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [stateCode, setStateCode] = useState('MH');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  // Password rule checkers
  const hasMinLength = password.length >= 8;
  const hasUppercase = /[A-Z]/.test(password);
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?]/.test(password);
  const isPasswordValid = hasMinLength && hasUppercase && hasNumber && hasSymbol;
  const isPasswordMatched = password.length > 0 && password === confirmPassword;

  // Phone validation
  const isPhoneValid = /^[6-9]\d{9}$/.test(phone);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError('Please enter a valid full name (minimum 2 characters).');
      return;
    }

    if (!isPhoneValid) {
      setError('Please enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.');
      return;
    }

    if (!isPasswordValid) {
      setError('Password must meet all security complexity requirements.');
      return;
    }

    if (!isPasswordMatched) {
      setError('Passwords do not match. Please re-enter your password.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim() || undefined,
        abhaId: abhaId.trim() || undefined,
        password,
        stateCode,
      };

      const res = await api.post('/auth/register', payload);

      if (res.data?.user) {
        // Immediate automatic session login upon successful registration
        loginSuccess(res.data.user);
      } else {
        // If redirecting to login
        onSwitchToLogin();
      }
    } catch (err) {
      const serverMsg =
        err.response?.data?.error ||
        err.response?.data?.fields?.[0]?.msg ||
        'Registration failed. Please check your information and try again.';
      setError(serverMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div style={{ textAlign: 'center', maxWidth: '640px', margin: '0 auto 1.75rem auto' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--gov-blue-darkest)', marginBottom: '0.5rem' }}>
          PM-JAY Unified National Registration
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Create a beneficiary account for Ayushman Bharat PM-JAY services.
        </p>
      </div>

      <div className="login-panel" style={{ maxWidth: '620px', margin: '0 auto' }}>
        {error && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.75rem 1rem',
              background: 'var(--gov-red-soft)',
              border: '1px solid #fca5a5',
              borderRadius: 'var(--radius-md)',
              color: 'var(--gov-red)',
              fontSize: '0.85rem',
              marginBottom: '1.25rem',
            }}
          >
            <AlertCircle size={18} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {/* 2. Full Name */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-name">
              <User size={16} />
              <span>Full Legal Name (as per Aadhaar / Official ID) *</span>
            </label>
            <input
              id="register-name"
              type="text"
              className="form-input"
              placeholder="e.g. Ramesh Chandra Sharma"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              disabled={loading}
              required
              autoComplete="name"
            />
          </div>

          {/* 3. Mobile Number */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-phone">
              <Phone size={16} />
              <span>Mobile Number (+91 Indian Format) *</span>
            </label>
            <div style={{ display: 'flex', alignItems: 'center', position: 'relative' }}>
              <span
                style={{
                  position: 'absolute',
                  left: '0.75rem',
                  fontSize: '0.875rem',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                }}
              >
                +91
              </span>
              <input
                id="register-phone"
                type="tel"
                className="form-input"
                placeholder="9876543210"
                maxLength={10}
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ''))}
                disabled={loading}
                required
                style={{ paddingLeft: '2.75rem' }}
                autoComplete="tel-national"
              />
            </div>
            <span className="form-helper">
              Must be a valid 10-digit Indian mobile number for OTP notifications and verification.
            </span>
          </div>

          {/* 4. ABHA ID / Aadhaar Hash */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-abha">
              <FileCheck2 size={16} />
              <span>ABHA ID (Ayushman Bharat Health Account) / Aadhaar Hash</span>
            </label>
            <input
              id="register-abha"
              type="text"
              className="form-input"
              placeholder="e.g. 14-8765-4321-0987 or SHA-256 Hash"
              value={abhaId}
              onChange={(e) => setAbhaId(e.target.value)}
              disabled={loading}
            />
            <span className="form-helper">
              Optional during initial registration. Links your verified health records and entitlement.
            </span>
          </div>

          {/* 5. State / UT Selection */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-state">
              <span>State / UT Administrative Authority</span>
            </label>
            <select
              id="register-state"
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
              <option value="BR">Bihar (BR - SHA)</option>
              <option value="RJ">Rajasthan (RJ - SHA)</option>
              <option value="MP">Madhya Pradesh (MP - SHA)</option>
            </select>
          </div>

          {/* 6. Password */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-password">
              <Lock size={16} />
              <span>Account Password *</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="register-password"
                type={showPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Enter a strong, secure password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={loading}
                required
                autoComplete="new-password"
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

            {/* Password Security Complexity Indicators */}
            <div
              style={{
                marginTop: '0.5rem',
                padding: '0.65rem 0.85rem',
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border-light)',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.775rem',
              }}
            >
              <div style={{ fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.35rem' }}>
                Password Security Requirements:
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.25rem' }}>
                <span style={{ color: hasMinLength ? 'var(--gov-green)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  {hasMinLength ? '✓' : '○'} Min. 8 characters
                </span>
                <span style={{ color: hasUppercase ? 'var(--gov-green)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  {hasUppercase ? '✓' : '○'} Uppercase letter (A-Z)
                </span>
                <span style={{ color: hasNumber ? 'var(--gov-green)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  {hasNumber ? '✓' : '○'} Number (0-9)
                </span>
                <span style={{ color: hasSymbol ? 'var(--gov-green)' : 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  {hasSymbol ? '✓' : '○'} Special symbol (!@#$)
                </span>
              </div>
            </div>
          </div>

          {/* 7. Confirm Password */}
          <div className="form-group">
            <label className="form-label" htmlFor="register-confirm-password">
              <Lock size={16} />
              <span>Confirm Password *</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="register-confirm-password"
                type={showConfirmPassword ? 'text' : 'password'}
                className="form-input"
                placeholder="Re-type your password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={loading}
                required
                autoComplete="new-password"
                style={{ paddingRight: '2.5rem' }}
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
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
                aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
              >
                {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
            {confirmPassword.length > 0 && (
              <span
                style={{
                  fontSize: '0.775rem',
                  marginTop: '0.25rem',
                  display: 'block',
                  color: isPasswordMatched ? 'var(--gov-green)' : 'var(--gov-red)',
                  fontWeight: 600,
                }}
              >
                {isPasswordMatched ? '✓ Passwords match' : '✕ Passwords do not match'}
              </span>
            )}
          </div>

          {/* Submit Registration Button */}
          <button
            type="submit"
            className="btn btn-primary btn-block"
            disabled={loading || !isPasswordValid || !isPasswordMatched || !isPhoneValid}
            style={{ marginTop: '1.25rem' }}
          >
            {loading ? (
              <span>Registering Account & Enrolling Session...</span>
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}>
                <ShieldCheck size={18} />
                <span>Create beneficiary account</span>
                <ArrowRight size={16} />
              </span>
            )}
          </button>
        </form>

        {/* Back to Login Link */}
        <div style={{ marginTop: '1.5rem', textAlign: 'center', paddingTop: '1rem', borderTop: '1px solid var(--border-light)' }}>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            Already have an active account?{' '}
          </span>
          <button
            type="button"
            onClick={onSwitchToLogin}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--gov-blue-dark)',
              fontWeight: 700,
              fontSize: '0.875rem',
              cursor: 'pointer',
              textDecoration: 'underline',
            }}
          >
            Sign In to Portal
          </button>
        </div>
      </div>
    </div>
  );
}
