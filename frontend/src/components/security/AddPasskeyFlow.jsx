import React, { useState } from 'react';
import { Plus, Fingerprint, ShieldCheck, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { useWebAuthn } from '../../hooks/useWebAuthn';
import { useAuth } from '../../hooks/useAuth';

export default function AddPasskeyFlow({ onPasskeyAdded }) {
  const { supported, addPasskey } = useWebAuthn();
  const { user } = useAuth();
  const isStaff = ['hospital_operator', 'admin', 'auditor'].includes(user?.role);
  const [isOpen, setIsOpen] = useState(false);
  const [deviceName, setDeviceName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [success, setSuccess] = useState(false);

  const handleRegister = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const label = deviceName.trim() || 'My Device Passkey';
      await addPasskey(label, isStaff ? password : undefined);
      setSuccess(true);
      if (onPasskeyAdded) onPasskeyAdded();
      setTimeout(() => {
        setIsOpen(false);
        setSuccess(false);
        setDeviceName('');
      }, 1500);
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Passkey enrollment could not be completed.');
    } finally {
      setPassword('');
      setLoading(false);
    }
  };

  if (!supported) {
    return (
      <div className="alert alert-info">
        <AlertCircle size={18} />
        <span>Passkey registration is not supported on this browser/platform.</span>
      </div>
    );
  }

  return (
    <div style={{ marginBottom: '1.5rem' }}>
      {!isOpen ? (
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => setIsOpen(true)}
        >
          <Plus size={18} />
          <span>Add New Passkey / Security Key</span>
        </button>
      ) : (
        <div className="card" style={{ border: '2px solid var(--gov-blue-dark)', background: '#ffffff' }}>
          <h4 className="card-title">
            <Fingerprint size={20} color="var(--gov-blue-dark)" />
            <span>Register a New Passkey</span>
          </h4>

          <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
            When you register, your device may ask for its PIN, a biometric, or a security key.
          </p>

          {error && (
            <div className="alert alert-error">
              <AlertCircle size={18} />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="alert alert-success">
              <CheckCircle2 size={18} />
              <span>Passkey registered successfully!</span>
            </div>
          )}

          <form onSubmit={handleRegister}>
            {isStaff && (
              <div className="form-group">
                <label className="form-label" htmlFor="staff-passkey-password">Staff account password</label>
                <input
                  id="staff-passkey-password" className="form-input" type="password"
                  autoComplete="current-password" value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={loading || success} required
                />
              </div>
            )}
            <div className="form-group">
              <label className="form-label" htmlFor="device-name-input">
                Device / Passkey Name (Optional)
              </label>
              <input
                id="device-name-input"
                type="text"
                className="form-input"
                placeholder="e.g. My Laptop Windows Hello or iPhone Passkey"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                disabled={loading || success}
                maxLength={50}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.25rem' }}>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={loading || success}
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    <span>Awaiting Authenticator...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={18} />
                    <span>Register Passkey Now</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => { setIsOpen(false); setError(null); setPassword(''); }}
                disabled={loading}
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
