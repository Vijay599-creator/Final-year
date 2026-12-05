import { lazy, Suspense, useState } from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import secureApi from '../../../frontend/src/services/api';
import { authenticateWithPasskey } from '../../../frontend/src/services/webauthn';
import { AuthProvider, useAuth } from '../../../frontend/src/hooks/useAuth';
import SecuritySettings from '../../../frontend/src/pages/SecuritySettings';
import ShamirRecoveryModal from '../../../frontend/src/components/security/ShamirRecoveryModal';
import AyushmanQrCard from '../../../frontend/src/components/beneficiary/AyushmanQrCard';
import AuditIntegrityViewer from '../../../frontend/src/components/operator/AuditIntegrityViewer';
import { api } from './api';

const QrScannerModal = lazy(() => import('../../../frontend/src/components/operator/QrScannerModal'));

export async function signOutSecureTrust() {
  try {
    await secureApi.post('/auth/logout');
  } catch (error) {
    if (error.response?.status !== 401) throw error;
  }
}

async function openWorkflow() {
  const session = await api('/session');
  await api('/auth/securetrust', session.csrfToken, {});
}

export function LinkedSignIn({ portal, onLogin }) {
  const beneficiary = portal === 'BENEFICIARY';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState(false);

  async function complete() {
    await openWorkflow();
    onLogin();
  }

  async function signIn(authenticate) {
    setBusy(true);
    setError('');
    try {
      const { user } = await authenticate();
      if ((user.role === 'beneficiary') !== beneficiary) {
        throw new Error('Choose the sign-in workspace for this account.');
      }
      await complete();
    } catch (error) {
      setError(error.response?.data?.error || error.message || 'Unable to sign in to the linked account.');
    } finally {
      setBusy(false);
    }
  }

  function passwordSignIn(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const identifier = fields.get('identifier');
    const password = fields.get('password');
    void signIn(async () => {
      const response = beneficiary
        ? await secureApi.post('/auth/beneficiary/password', { phone: identifier, password })
        : await secureApi.post('/auth/login', { identifier, password });
      return response.data;
    });
  }

  return <section className="linked-sign-in" aria-label="Linked account sign-in">
    <button type="button" className="outline" disabled={busy}
      onClick={() => void signIn(() => authenticateWithPasskey(null, beneficiary ? 'beneficiary' : 'staff'))}>
      <KeyRound size={17} /> Sign in with a passkey
    </button>
    <details>
      <summary>Use a linked account password</summary>
      <form className="case-form" onSubmit={passwordSignIn}>
        <label htmlFor="linked-identifier">{beneficiary ? 'Linked mobile number' : 'Linked staff user ID'}</label>
        <input name="identifier" id="linked-identifier" autoComplete="username" required />
        <label htmlFor="linked-password">Account password</label>
        <input name="password" id="linked-password" type="password" autoComplete="current-password" required />
        <button className="primary" disabled={busy}>Sign in to linked account</button>
      </form>
    </details>
    <button type="button" className="text-button" disabled={busy}
      onClick={() => void signIn(async () => (await secureApi.get('/auth/session')).data)}>Resume linked session</button>
    {!beneficiary && <button type="button" className="text-button" onClick={() => setRecovery(true)}>Recover staff account</button>}
    {error && <p role="alert" className="error">{error}</p>}
    {recovery && <div className="secure-controls"><AuthProvider>
      <ShamirRecoveryModal initialMode="reconstitute" onRecovered={complete} onClose={() => setRecovery(false)} />
    </AuthProvider></div>}
  </section>;
}

function SecurityActions({ onBack }) {
  const { user, initialLoading } = useAuth();
  const [recovery, setRecovery] = useState(false);
  const [accountQr, setAccountQr] = useState(false);
  if (initialLoading) return <p role="status">Checking account security…</p>;
  if (!user) return <p role="alert">Your linked session expired. Sign in again.</p>;
  return <>
    <SecuritySettings onBack={onBack} />
    {['hospital_operator', 'admin'].includes(user.role) && (
      <button type="button" className="outline" onClick={() => setRecovery(true)}>
        <ShieldCheck size={17} /> Manage account recovery
      </button>
    )}
    {recovery && <ShamirRecoveryModal onClose={() => setRecovery(false)} />}
    {user.role === 'beneficiary' && <details>
      <summary>SecureTrust account verification QR</summary>
      {accountQr ? <AyushmanQrCard />
        : <button className="outline" onClick={() => setAccountQr(true)}>Open account QR</button>}
    </details>}
    {['hospital_operator', 'admin'].includes(user.role) && <button className="outline" onClick={() => setAccountQr(true)}>
      Verify SecureTrust account QR
    </button>}
    {accountQr && user.role !== 'beneficiary' &&
      <Suspense fallback={<p role="status">Opening scanner…</p>}>
        <QrScannerModal onClose={() => setAccountQr(false)} onVerified={undefined} />
      </Suspense>}
    {['admin', 'auditor'].includes(user.role) && <AuditIntegrityViewer canSync={user.role === 'admin'} />}
  </>;
}

export function SecureTrustPanel({ onBack }) {
  return <section className="workspace-card secure-controls">
    <Link className="help-link back" to="/">Back to workspace</Link>
    <AuthProvider><SecurityActions onBack={onBack} /></AuthProvider>
  </section>;
}
