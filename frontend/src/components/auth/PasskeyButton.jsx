import React from 'react';
import { Fingerprint, ShieldCheck, Loader2 } from 'lucide-react';

export default function PasskeyButton({ onClick, loading = false, disabled = false, text = "Continue with Passkey" }) {
  return (
    <button
      type="button"
      className="btn btn-passkey btn-block"
      onClick={onClick}
      disabled={loading || disabled}
    >
      {loading ? (
        <>
          <Loader2 size={20} className="animate-spin" />
          <span>Verifying with Authenticator...</span>
        </>
      ) : (
        <>
          <Fingerprint size={20} />
          <span>{text}</span>
        </>
      )}
    </button>
  );
}
