import { lazy, Suspense, useEffect, useState } from 'react';
import { QrCode } from 'lucide-react';
import { api } from './api';

const QrScannerModal = lazy(() => import('../../../frontend/src/components/operator/QrScannerModal'));

export function CardQr({ endpoint, csrfToken }) {
  const [qr, setQr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!qr) return;
    const timer = window.setTimeout(() => setQr(null), Math.max(0, Date.parse(qr.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [qr]);

  async function issue() {
    setBusy(true);
    setError('');
    try {
      const { default: QRCode } = await import('qrcode');
      const { payload, expiresAt } = await api(endpoint + '/card/qr', csrfToken, {});
      const image = await QRCode.toDataURL(payload, { width: 220, margin: 3, errorCorrectionLevel: 'M' });
      setQr({ image, expiresAt });
    } catch (error) {
      setQr(null);
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="case-section" aria-label="Card verification code">
    <button className="outline" disabled={busy} onClick={() => void issue()}>
      <QrCode size={17} /> {qr ? 'Replace card QR' : 'Generate card QR'}
    </button>
    {qr && <div role="status">
      <img src={qr.image} alt="Signed demonstration card QR" width="220" height="220" />
      <p className="field-note">Valid for one verification. Expires at {new Date(qr.expiresAt).toLocaleTimeString('en-IN', {
        timeZone: 'Asia/Kolkata', timeZoneName: 'short',
      })}.</p>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

export function VerifyCardQr({ csrfToken }) {
  const [open, setOpen] = useState(false);
  return <div className="secure-controls">
    <button className="outline" onClick={() => setOpen(true)}><QrCode size={17} /> Verify card QR</button>
    {open && <Suspense fallback={<p role="status">Opening scanner…</p>}>
      <QrScannerModal onClose={() => setOpen(false)} onVerified={undefined}
        verifyPayload={payload => api('/operator/verify-card-qr', csrfToken, { payload })} />
    </Suspense>}
  </div>;
}
