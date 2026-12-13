import React, { useState, useEffect, useRef } from 'react';
import { supabase } from './integrations/supabase/client';
import { security } from './security-api';
import { useCopy } from './lang';
import { Camera, Eye, Loader2, CheckCircle2, XCircle, ShieldAlert } from 'lucide-react';

/**
 * Face verification (demonstration / synthetic only).
 *
 * This component uses the EXISTING edge-function actions `face_run` and
 * `face_clear` backed by `st_face_trials`. It never uploads a face image and
 * never claims real liveness or identity verification: production PAD and
 * face matching require an authorized provider (e.g. AWS Rekognition Face
 * Liveness + CompareFaces) that is not configured in this environment.
 * When the synthetic provider is disabled, the edge function returns 503 and
 * this UI shows that truthfully instead of a success state.
 */
export function FaceVerification({ session }) {
  const c = useCopy();
  const [step, setStep] = useState('consent'); // consent, camera, result
  const [consentGiven, setConsentGiven] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const [providerEnabled, setProviderEnabled] = useState(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const cameraRequestRef = useRef(0);

  useEffect(() => {
    loadHistory();
    loadStatus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
  }, []);

  async function loadStatus() {
    try {
      const data = await security('status');
      setProviderEnabled(Boolean(data?.synthetic));
    } catch {
      setProviderEnabled(false);
    }
  }

  async function loadHistory() {
    try {
      const { data, error: historyError } = await supabase
        .from('st_face_trials')
        .select('id,outcome,tested_at,consent_version')
        .eq('owner_id', session.user.id)
        .order('tested_at', { ascending: false })
        .limit(10);
      if (historyError) throw historyError;
      setHistory(data || []);
    } catch (err) {
      console.error('History load error:', err);
    }
  }

  function giveConsent() {
    setConsentGiven(true);
    setStep('camera');
  }

  async function startCamera() {
    setCameraError('');
    const requestId = ++cameraRequestRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (requestId !== cameraRequestRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      if (!videoRef.current) throw new Error('Camera preview is unavailable.');
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setCameraOn(true);
    } catch {
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraOn(false);
      setCameraError(c.cameraError || 'Camera unavailable. Check browser permissions.');
    }
  }

  function stopCamera() {
    cameraRequestRef.current += 1;
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCameraOn(false);
  }

  async function runSyntheticTrial(scenario) {
    setRunning(true);
    setError('');
    try {
      const data = await security('face_run', { consent: 'no-upload-v1', scenario });
      setResult({ outcome: data.outcome, testedAt: data.tested_at });
      setStep('result');
      stopCamera();
      await loadHistory();
    } catch (err) {
      // A disabled synthetic provider surfaces as an unavailable message —
      // show that honestly instead of a verification result.
      const message = err?.message || '';
      if (/not enabled|unavailable/i.test(message)) {
        setProviderEnabled(false);
        setError(c.faceProviderUnavailable || 'Face verification provider is not enabled in this environment.');
      } else {
        setError(message || c.verifyFailed || 'Verification failed');
      }
    } finally {
      setRunning(false);
    }
  }

  async function clearHistory() {
    setError('');
    try {
      await security('face_clear');
      setHistory([]);
    } catch (err) {
      setError(err.message || c.actionError);
    }
  }

  function retry() {
    setResult(null);
    setError('');
    setConsentGiven(false);
    setStep('consent');
    stopCamera();
  }

  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span />{c.faceVerificationTitle}</p>
      <h1>{c.faceVerificationTitle}</h1>
      <p className="muted">{c.faceVerificationIntro}</p>

      {providerEnabled === false && (
        <p className="error" role="alert">
          <ShieldAlert size={16} /> {c.faceProviderUnavailable || 'Face verification provider is not enabled in this environment. Production liveness and face matching require an authorized provider.'}
        </p>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      {step === 'consent' && (
        <section className="panel">
          <h2>{c.consentTitle}</h2>
          <p>{c.consentExplanation}</p>
          <ul>
            <li>{c.consentPoint1}</li>
            <li>{c.consentPoint2}</li>
            <li>{c.consentPoint3}</li>
            <li>{c.consentPoint4}</li>
          </ul>
          <div className="actions">
            <button type="button" className="secondary" onClick={giveConsent}>
              {c.giveConsent}
            </button>
          </div>
        </section>
      )}

      {step === 'camera' && (
        <section className="panel">
          <h2>{c.cameraSetup}</h2>
          <p>{c.cameraInstructions}</p>

          {cameraError && <p className="error" role="alert">{cameraError}</p>}

          <div className="camera-container" style={{ display: cameraOn ? undefined : 'none' }}>
            <video ref={videoRef} autoPlay muted playsInline className="camera-preview" />
            <div className="camera-overlay">
              <div className="face-frame" />
              <p className="muted">{c.positionFace}</p>
            </div>
          </div>

          <div className="actions">
            {!cameraOn && (
              <button type="button" className="secondary" onClick={startCamera} disabled={!consentGiven}>
                <Camera size={16} /> {c.enableCamera}
              </button>
            )}
            {cameraOn && (
              <>
                <button type="button" className="secondary" onClick={stopCamera}>
                  {c.stopCamera}
                </button>
                <button
                  type="button"
                  className="primary"
                  onClick={() => runSyntheticTrial('pass')}
                  disabled={running || providerEnabled === false}
                >
                  {running ? <Loader2 size={16} className="spin" /> : <Eye size={16} />}
                  {c.startVerification}
                </button>
              </>
            )}
          </div>
          <p className="muted">{c.consentPoint3}</p>
        </section>
      )}

      {step === 'result' && result && (
        <section className="panel result-panel">
          <h2>{c.verificationResult}</h2>
          <div className={result.outcome === 'synthetic_pass' ? 'result-status text-green-600' : 'result-status text-red-600'}>
            {result.outcome === 'synthetic_pass' ? <CheckCircle2 size={32} /> : <XCircle size={32} />}
            <h3>{result.outcome.replace(/_/g, ' ')}</h3>
            <p className="muted">{c.consentExplanation}</p>
          </div>
          <div className="actions">
            <button type="button" className="secondary" onClick={retry}>
              {c.retryVerification}
            </button>
          </div>
        </section>
      )}

      {history.length > 0 && (
        <section className="panel">
          <h2>{c.verificationHistory}</h2>
          <ul className="history-list">
            {history.map((event) => (
              <li key={event.id} className="history-item">
                <span>{event.outcome}</span>
                <small>{new Date(event.tested_at).toLocaleString()}</small>
              </li>
            ))}
          </ul>
          <div className="actions">
            <button type="button" className="secondary" onClick={clearHistory}>
              {c.clearHistory || 'Clear history'}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}
