import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import api from '../../services/api';
import { AlertCircle, Camera, CheckCircle2, QrCode, ShieldCheck, X } from 'lucide-react';

function decodeQr(source, width, height, canvas) {
  const scale = Math.min(1, 1600 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data;
}

export default function QrScannerModal({ onClose, onVerified, verifyPayload = null }) {
  const [qrInput, setQrInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const video = useRef(null);

  useEffect(() => {
    if (!cameraOn) return undefined;

    let cancelled = false;
    let stream;
    let timer;
    const preview = video.current;
    const canvas = document.createElement('canvas');

    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        preview.srcObject = stream;
        await preview.play();
        if (cancelled) return;

        timer = window.setInterval(() => {
          if (!preview.videoWidth || !preview.videoHeight) return;
          try {
            const payload = decodeQr(preview, preview.videoWidth, preview.videoHeight, canvas);
            if (payload) {
              setQrInput(payload);
              setCameraOn(false);
            }
          } catch {
            setError('Camera capture failed. Upload a QR image or paste its payload.');
            setCameraOn(false);
          }
        }, 250);
      } catch {
        if (cancelled) return;
        setError('Camera access is unavailable. Upload a QR image or paste its payload.');
        setCameraOn(false);
      }
    }

    startCamera();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach((track) => track.stop());
      preview.srcObject = null;
    };
  }, [cameraOn]);

  async function readImage(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setCameraOn(false);
    setError(null);
    setResult(null);
    setQrInput('');
    setDecodingImage(true);
    let image;
    try {
      if (file.size > 12 * 1024 * 1024) {
        setError('Choose an image smaller than 12 MB.');
        return;
      }
      image = await createImageBitmap(file);
      const payload = decodeQr(image, image.width, image.height, document.createElement('canvas'));
      if (payload) {
        setQrInput(payload);
      } else {
        setError('The image does not contain a readable QR code.');
      }
    } catch {
      setError('The image could not be opened. Try a PNG or JPEG.');
    } finally {
      image?.close();
      setDecodingImage(false);
    }
  }

  async function handleVerify(event) {
    event.preventDefault();
    const qrPayload = qrInput.trim();
    if (!qrPayload) return;
    if (qrPayload.length > 512) {
      setError('Use a current QR from the beneficiary portal.');
      return;
    }

    setCameraOn(false);
    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const data = verifyPayload ? await verifyPayload(qrPayload) : (await api.post('/qr/verify', { qrPayload })).data;
      setResult(data);
      setQrInput('');
      onVerified?.();
    } catch (err) {
      setError(err.response?.data?.error || (verifyPayload ? err.message : 'QR verification failed.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{
      position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', display: 'flex',
      alignItems: 'center', justifyContent: 'center', zIndex: 1000, padding: '1rem',
    }}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="qr-dialog-title"
        className="card"
        style={{ width: '100%', maxWidth: '560px', maxHeight: '90vh', overflowY: 'auto', position: 'relative', margin: 0 }}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close QR verification"
          style={{ position: 'absolute', top: '1rem', right: '1rem', background: 'none', border: 'none', cursor: 'pointer' }}
        >
          <X size={20} />
        </button>

        <h3 className="card-title" id="qr-dialog-title">
          <QrCode size={22} color="var(--gov-blue-dark)" />
          <span>{verifyPayload ? 'Verify demonstration card QR' : 'Verify beneficiary QR'}</span>
        </h3>

        {error && (
          <div className="alert alert-error" role="alert">
            <AlertCircle size={18} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleVerify}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={loading || decodingImage}
            onClick={() => {
              if (!cameraOn) {
                setResult(null);
                setError(null);
                setQrInput('');
              }
              setCameraOn(!cameraOn);
            }}
            style={{ marginBottom: '1rem' }}
          >
            <Camera size={16} />
            {cameraOn ? 'Stop camera' : 'Scan with camera'}
          </button>
          {cameraOn && (
            <video
              ref={video}
              playsInline
              muted
              aria-label="QR camera preview"
              style={{ width: '100%', maxHeight: '240px', marginBottom: '1rem', background: '#111827' }}
            />
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="qr-image-input">Upload QR image</label>
            <input id="qr-image-input" type="file" accept="image/*" onChange={readImage} disabled={loading || decodingImage} />
          </div>
          {decodingImage && <p role="status">Reading QR image…</p>}
          <div className="form-group">
            <label className="form-label" htmlFor="qr-payload-input">QR payload</label>
            <textarea
              id="qr-payload-input"
              className="form-input"
              rows={3}
              placeholder="Scan, upload, or paste the beneficiary’s QR payload"
              value={qrInput}
              onChange={(event) => {
                setQrInput(event.target.value);
                setResult(null);
                setError(null);
              }}
              maxLength={512}
              spellCheck={false}
              disabled={loading || decodingImage}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary btn-block" disabled={loading || decodingImage || !qrInput.trim()}>
            <ShieldCheck size={16} />
            {loading ? 'Verifying…' : 'Verify and use QR'}
          </button>
        </form>

        {result?.verified && (
          <div className="alert alert-success" role="status" style={{ alignItems: 'flex-start', marginTop: '1rem' }}>
            <CheckCircle2 size={20} />
            {result.card ? <div>
              <strong>Demonstration card verified</strong>
              <div>Card {result.card.reference}</div>
              <div>Card status {result.card.status}</div>
            </div> : <div>
              <strong>Beneficiary account verified</strong>
              <div>{result.beneficiary.fullName}</div>
              {result.beneficiary.state && <div>State {result.beneficiary.state}</div>}
              <div>Account status {result.beneficiary.status}</div>
            </div>}
          </div>
        )}
      </div>
    </div>
  );
}
