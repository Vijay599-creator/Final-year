import React, { useState } from 'react';
import RoleSelector from '../components/auth/RoleSelector';
import BeneficiaryLogin from '../components/auth/BeneficiaryLogin';
import OperatorLogin from '../components/auth/OperatorLogin';
import ShamirRecoveryModal from '../components/security/ShamirRecoveryModal';
import { useAuth } from '../hooks/useAuth';
import { Shield, Lock, FileCheck, KeyRound } from 'lucide-react';

export default function LoginPage({ onSwitchToRegister }) {
  const { selectedRole } = useAuth();
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false);

  return (
    <div className="container" style={{ padding: '2rem 1.25rem' }}>
      <div style={{ textAlign: 'center', maxWidth: '640px', margin: '0 auto 2rem auto' }}>
        <h2 style={{ fontSize: '1.75rem', fontWeight: 700, color: 'var(--gov-blue-darkest)', marginBottom: '0.5rem' }}>
          Ayushman Bharat PM-JAY Portal Login
        </h2>
        <p style={{ color: 'var(--text-secondary)', fontSize: '0.95rem' }}>
          Secure, phishing-resistant access to PM-JAY health insurance benefits and hospital verification systems.
        </p>
      </div>

      <div className="login-panel">
        {/* Step 1: User Role Selection */}
        <RoleSelector />

        {/* Step 2: Role-Specific Authentication Flow */}
        {selectedRole === 'beneficiary' ? (
          <BeneficiaryLogin />
        ) : (
          <div>
            <OperatorLogin />

            {/* Emergency Recovery Option */}
            <div style={{ marginTop: '1.25rem', textAlign: 'center', paddingTop: '0.75rem', borderTop: '1px dashed var(--border-light)' }}>
              <button
                type="button"
                onClick={() => setIsRecoveryOpen(true)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--gov-blue-dark)',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <KeyRound size={14} />
                <span>Emergency 3-of-5 Trustee Key Recovery</span>
              </button>
            </div>
          </div>
        )}

        {/* Dedicated Registration Navigation */}
        <div style={{ marginTop: '1.5rem', textAlign: 'center', paddingTop: '1rem', borderTop: '1px solid var(--border-light)' }}>
          <span style={{ color: 'var(--text-secondary)', fontSize: '0.875rem' }}>
            New to the platform?{' '}
          </span>
          <button
            type="button"
            onClick={onSwitchToRegister}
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
            Create an Account / Register
          </button>
        </div>
      </div>

      {/* Trust & Security Badges */}
      <div style={{
        maxWidth: '520px',
        margin: '1.5rem auto',
        display: 'flex',
        justifyContent: 'space-around',
        fontSize: '0.8rem',
        color: 'var(--text-muted)',
        textAlign: 'center',
        flexWrap: 'wrap',
        gap: '1rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Shield size={16} color="var(--gov-blue-dark)" />
          <span>FIDO2 / WebAuthn Certified</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Lock size={16} color="var(--gov-green)" />
          <span>256-Bit SSL Encrypted</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <FileCheck size={16} color="var(--gov-saffron)" />
          <span>NHA Security Compliance</span>
        </div>
      </div>

      {/* Emergency Recovery Modal */}
      {isRecoveryOpen && (
        <ShamirRecoveryModal
          onClose={() => setIsRecoveryOpen(false)}
          initialMode="reconstitute"
        />
      )}
    </div>
  );
}
