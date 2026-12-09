import React, { useEffect, useRef, useState } from 'react';
import api from '../../services/api';
import { AlertCircle, Clock, Copy, QrCode, RefreshCw, ShieldAlert } from 'lucide-react';

export default function AyushmanQrCard() {
  const [qrData, setQrData] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [loading, setLoading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const started = useRef(false);

  async function fetchQr() {
    setLoading(true);
    setError(null);
    setNotice(null);
    try {
      const { data } = await api.post('/qr/issue');
      setTimeLeft(Math.max(0, Math.ceil((Date.parse(data.expiresAt) - Date.now()) / 1000)));
      setQrData(data);
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to issue a verification QR.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    fetchQr();
  }, []);

  useEffect(() => {
    if (!qrData) return undefined;

    const expiresAt = Date.parse(qrData.expiresAt);
    const timer = window.setInterval(() => {
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setTimeLeft(seconds);
      if (seconds === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [qrData]);

  async function handleRevoke() {
    setRevoking(true);
    setError(null);
    setNotice(null);
    try {
      await api.delete(`/qr/revoke/${qrData.tokenId}`);
      setQrData(null);
      setNotice('QR revoked.');
    } catch (err) {
      setError(err.response?.data?.error || 'Unable to revoke this QR.');
    } finally {
      setRevoking(false);
    }
  }

  async function copyPayload() {
    try {
      await navigator.clipboard.writeText(qrData.rawPayload);
      setError(null);
      setNotice('QR payload copied.');
    } catch {
      setError('Clipboard access is unavailable. Present the QR image to the operator.');
    }
  }

  const active = Boolean(qrData && timeLeft > 0);
  const countdown = `${Math.floor(timeLeft / 60)}:${String(timeLeft % 60).padStart(2, '0')}`;

  return (
    <div className="card" style={{ border: '2px solid var(--gov-blue-dark)' }}>
      <h3 className="card-title">
        <QrCode size={22} color="var(--gov-blue-dark)" />
        <span>Beneficiary verification QR</span>
      </h3>
      <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
        Present this code to an authorized operator to verify your account once. Generating a new code cancels the previous unused code.
      </p>

      {error && (
        <div className="alert alert-error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && <div className="alert alert-success" role="status">{notice}</div>}

      <div style={{ minHeight: '215px', display: 'grid', placeItems: 'center', textAlign: 'center', margin: '1rem 0' }}>
        {active ? (
          <div>
            <img src={qrData.qrDataUrl} alt="Single-use beneficiary verification QR" width={200} height={200} />
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.35rem', fontSize: '0.85rem' }}>
              <Clock size={14} />
              <span>Expires in {countdown}</span>
            </div>
          </div>
        ) : (
          <span>{loading ? 'Generating QR…' : qrData ? 'QR expired.' : 'Generate a QR when you are ready to share it.'}</span>
        )}
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary" onClick={fetchQr} disabled={loading || revoking}>
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          Generate new QR
        </button>
        <button type="button" className="btn btn-secondary" onClick={copyPayload} disabled={loading || revoking || !active}>
          <Copy size={15} />
          Copy payload
        </button>
        <button type="button" className="btn btn-danger" onClick={handleRevoke} disabled={loading || revoking || !active}>
          <ShieldAlert size={15} />
          {revoking ? 'Revoking…' : 'Revoke QR'}
        </button>
      </div>
    </div>
  );
}
