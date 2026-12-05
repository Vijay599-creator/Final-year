import React from 'react';
import { HelpCircle, RefreshCw } from 'lucide-react';

export default function FallbackBanner({ onSwitchMethod, currentMethod = 'passkey' }) {
  return (
    <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--border-light)', textAlign: 'center' }}>
      <button
        type="button"
        className="btn btn-secondary btn-block"
        style={{ fontSize: '0.875rem', minHeight: '40px' }}
        onClick={onSwitchMethod}
      >
        <RefreshCw size={15} />
        <span>
          {currentMethod === 'passkey'
            ? 'Use another sign-in method (OTP / Password)'
            : 'Sign in with Passkey instead'}
        </span>
      </button>
      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>
        Having trouble with device authentication? You can always use the standard verification method.
      </p>
    </div>
  );
}
