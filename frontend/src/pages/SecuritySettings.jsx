import React, { useEffect, useState } from 'react';
import { useWebAuthn } from '../hooks/useWebAuthn';
import { useAuth } from '../hooks/useAuth';
import PasskeyCard from '../components/security/PasskeyCard';
import AddPasskeyFlow from '../components/security/AddPasskeyFlow';
import FaceBiometricVerification from '../components/security/FaceBiometricVerification';
import { ShieldCheck, ArrowLeft, Key, Lock, Fingerprint, Info, ScanFace } from 'lucide-react';

export default function SecuritySettings({ onBack }) {
  const { user } = useAuth();
  const {
    credentials,
    fetchCredentials,
    removePasskey,
    updatePasskeyName,
    loading,
    error,
  } = useWebAuthn();
  const [showFaceEnroll, setShowFaceEnroll] = useState(false);
  const [showFaceVerify, setShowFaceVerify] = useState(false);

  useEffect(() => {
    fetchCredentials();
  }, []);

  return (
    <div className="container" style={{ padding: '2rem 1.25rem', maxWidth: '860px' }}>
      {/* Top Nav Back */}
      <div style={{ marginBottom: '1.5rem' }}>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={onBack}
          style={{ minHeight: '36px', padding: '0.35rem 0.75rem', fontSize: '0.85rem' }}
        >
          <ArrowLeft size={16} />
          <span>Back to Dashboard</span>
        </button>
      </div>

      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
          <ShieldCheck size={24} color="var(--gov-blue-dark)" />
          <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--gov-blue-darkest)' }}>
            Account Security & Passkey Management
          </h2>
        </div>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Manage your registered FIDO2/WebAuthn hardware keys, biometrics, and login methods for <strong>{user?.name}</strong>.
        </p>
      </div>

      {/* Passkey Info Banner */}
      <div className="card" style={{ background: 'var(--gov-blue-soft)', border: '1.5px solid #bfdbfe', marginBottom: '1.75rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
          <Info size={22} color="var(--gov-blue-dark)" style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <h4 style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--gov-blue-darkest)', marginBottom: '0.35rem' }}>
              Why use Passkeys for PM-JAY?
            </h4>
            <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Passkeys replace vulnerable SMS OTPs and passwords with cryptographic keys backed by your device's secure enclave.
              They cannot be phished, intercepted, or stolen in data breaches. Your biometric data (fingerprint or face) stays on your personal device and is <strong>never transmitted to or stored on our servers</strong>.
            </p>
          </div>
        </div>
      </div>

      {/* Add Passkey Action */}
      <div className="card">
        <h3 className="card-title">
          <Key size={20} color="var(--gov-blue-dark)" />
          <span>Registered Passkeys</span>
        </h3>

        <AddPasskeyFlow onPasskeyAdded={fetchCredentials} />

        {/* List of Registered Passkeys */}
        <div className="passkey-list">
          {credentials.length > 0 ? (
            credentials.map((cred) => (
              <PasskeyCard
                key={cred.id}
                credential={cred}
                onRevoke={removePasskey}
                onRename={updatePasskeyName}
              />
            ))
          ) : (
            <div style={{
              textAlign: 'center',
              padding: '2.5rem 1rem',
              background: 'var(--bg-subtle)',
              borderRadius: 'var(--radius-md)',
              border: '1.5px dashed var(--border-default)',
            }}>
              <Fingerprint size={42} color="var(--text-muted)" style={{ margin: '0 auto 0.75rem auto' }} />
              <h4 style={{ fontSize: '1rem', fontWeight: 600, color: 'var(--text-secondary)', marginBottom: '0.25rem' }}>
                No passkeys enrolled yet
              </h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', maxWidth: '400px', margin: '0 auto' }}>
                Click <strong>"Add New Passkey"</strong> above to register your fingerprint, Face ID, or Windows Hello for instant passwordless login.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Face Biometric Section */}
      <div className="card">
        <h3 className="card-title">
          <ScanFace size={20} color="var(--gov-blue-dark)" />
          <span>Face Biometric Verification</span>
        </h3>
        <p style={{ fontSize: '0.875rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
          Enroll your face as an additional verification method. Your face image is processed locally on your device — only a cryptographic hash is sent to the server.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-primary" onClick={() => setShowFaceEnroll(true)}>
            <ScanFace size={16} /> Enroll face biometric
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setShowFaceVerify(true)}>
            <Fingerprint size={16} /> Verify face
          </button>
        </div>
      </div>

      {/* Security Best Practices */}
      <div className="card">
        <h3 className="card-title">
          <Lock size={20} color="var(--gov-blue-dark)" />
          <span>Government Security Best Practices</span>
        </h3>
        <ul style={{ paddingLeft: '1.25rem', fontSize: '0.875rem', color: 'var(--text-secondary)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <li>Always enrol multiple passkeys (e.g. your primary phone and office laptop) to ensure you have a backup device.</li>
          <li>If you lose a device, immediately revoke that passkey from this screen to prevent unauthorized access.</li>
          <li>Never share your phone screen or screen unlock PIN with unauthorized persons at hospital kiosks.</li>
        </ul>
      </div>

      {showFaceEnroll && (
        <FaceBiometricVerification
          mode="enroll"
          onClose={() => setShowFaceEnroll(false)}
          onVerified={() => setShowFaceEnroll(false)}
        />
      )}
      {showFaceVerify && (
        <FaceBiometricVerification
          mode="verify"
          onClose={() => setShowFaceVerify(false)}
          onVerified={() => setShowFaceVerify(false)}
        />
      )}
    </div>
  );
}
