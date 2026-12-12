import React, { useState, useEffect, useRef } from 'react';
import { supabase } from '../../integrations/supabase/client';
import { useCopy } from '../../lang';
import { Camera, Eye, EyeOff, ShieldCheck, ShieldAlert, Loader2, CheckCircle2, XCircle } from 'lucide-react';

export function FaceVerification({ session }) {
  const c = useCopy();
  const [step, setStep] = useState('consent'); // consent, camera, challenge, verifying, result
  const [consentGiven, setConsentGiven] = useState(false);
  const [cameraOn, setCameraOn] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [challenge, setChallenge] = useState(null);
  const [challengeProgress, setChallengeProgress] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const timerRef = useRef(null);

  // Load verification history
  useEffect(() => {
    loadHistory();
  }, []);

  async function loadHistory() {
    try {
      const { data, error } = await supabase
        .from('biometric_verification_events')
        .select('*')
        .eq('user_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(10);

      if (error) throw error;
      setHistory(data || []);
    } catch (err) {
      console.error('History load error:', err);
    }
  }

  // Consent step
  function giveConsent() {
    setConsentGiven(true);
    setStep('camera');
  }

  function withdrawConsent() {
    setConsentGiven(false);
    setStep('consent');
  }

  // Camera step
  async function startCamera() {
    setCameraError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false,
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraOn(true);
    } catch (err) {
      setCameraError('Camera unavailable. Check browser permissions.');
    }
  }

  function stopCamera() {
    if (videoRef.current?.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setCameraOn(false);
  }

  // Challenge step
  async function generateChallenge() {
    setError('');
    try {
      const { data, error } = await supabase.functions.invoke('securetrust-security', {
        body: {
          action: 'generate_liveness_challenge',
          userId: session.user.id,
        },
      });

      if (error) throw error;
      setChallenge(data.challenge);
      setStep('challenge');
    } catch (err) {
      setError(err.message || 'Failed to generate challenge');
    }
  }

  // Verification step
  async function submitVerification() {
    setVerifying(true);
    setError('');

    try {
      // Capture frame
      const frame = captureFrame();

      // Submit to backend
      const { data, error } = await supabase.functions.invoke('securetrust-security', {
        body: {
          action: 'submit_face_verification',
          userId: session.user.id,
          challengeId: challenge.id,
          frameData: frame,
          challengeResponse: challengeProgress,
        },
      });

      if (error) throw error;

      setResult({
        status: data.status,
        livenessStatus: data.livenessStatus,
        faceMatchStatus: data.faceMatchStatus,
        padStatus: data.padStatus,
        failureReason: data.failureReason,
      });

      setStep('result');
      await loadHistory();
    } catch (err) {
      console.error('Verification error:', err);
      setError(err.message || 'Verification failed');
    } finally {
      setVerifying(false);
    }
  }

  function captureFrame() {
    if (!videoRef.current || !canvasRef.current) return null;
    const canvas = canvasRef.current;
    const video = videoRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.8);
  }

  // Retry
  function retry() {
    setResult(null);
    setError('');
    setStep('consent');
    stopCamera();
  }

  // Result status colors
  const statusColors = {
    verified: 'text-green-600',
    liveness_failed: 'text-red-600',
    face_match_failed: 'text-red-600',
    presentation_attack_suspected: 'text-red-600',
    insufficient_quality: 'text-orange-600',
    manual_review_required: 'text-blue-600',
  };

  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span />{c.faceVerificationTitle}</p>
      <h1>{c.faceVerificationTitle}</h1>

      {error && <p className="error" role="alert">{error}</p>}

      {/* Consent Step */}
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
            <button className="secondary" onClick={giveConsent}>
              {c.giveConsent}
            </button>
          </div>
        </section>
      )}

      {/* Camera Step */}
      {step === 'camera' && (
        <section className="panel">
          <h2>{c.cameraSetup}</h2>
          <p>{c.cameraInstructions}</p>

          {cameraError && <p className="error">{cameraError}</p>}

          {cameraOn ? (
            <div className="camera-container">
              <video ref={videoRef} autoPlay muted playsInline className="camera-preview" />
              <canvas ref={canvasRef} className="hidden" />
              <div className="camera-overlay">
                <div className="face-frame" />
                <p className="muted">{c.positionFace}</p>
              </div>
            </div>
          ) : null}

          <div className="actions">
            {!cameraOn && (
              <button className="secondary" onClick={startCamera} disabled={!consentGiven}>
                {c.enableCamera}
              </button>
            )}
            {cameraOn && (
              <>
                <button className="secondary" onClick={stopCamera}>
                  {c.stopCamera}
                </button>
                <button className="primary" onClick={generateChallenge}>
                  {c.startVerification}
                </button>
              </>
            )}
          </div>
        </section>
      )}

      {/* Challenge Step */}
      {step === 'challenge' && challenge && (
        <section className="panel">
          <h2>{c.livenessChallenge}</h2>
          <div className="challenge-card">
            <div className="challenge-icon">
              {challenge.type === 'blink_once' && <Eye size={24} />}
              {challenge.type === 'blink_twice' && <Eye size={24} />}
              {challenge.type === 'look_left' && <EyeOff size={24} />}
              {challenge.type === 'look_right' && <EyeOff size={24} />}
              {challenge.type === 'look_straight' && <Eye size={24} />}
            </div>
            <h3>{challenge.instruction}</h3>
            <p className="muted">{challenge.description}</p>
            <div className="progress-bar">
              <div
                className="progress-fill"
                style={{ width: `${challengeProgress}%` }}
              />
            </div>
            <p className="muted">{c.challengeProgress.replace('{progress}', challengeProgress)}</p>
          </div>

          <div className="actions">
            <button className="secondary" onClick={() => setStep('camera')}>
              {c.back}
            </button>
            <button className="primary" onClick={submitVerification} disabled={challengeProgress < 100}>
              {c.submitVerification}
            </button>
          </div>
        </section>
      )}

      {/* Verifying Step */}
      {step === 'verifying' && (
        <section className="panel">
          <h2>{c.verifying}</h2>
          <div className="verifying-spinner">
            <Loader2 size={32} className="spin" />
          </div>
          <p>{c.verifyingMessage}</p>
        </section>
      )}

      {/* Result Step */}
      {step === 'result' && result && (
        <section className="panel result-panel">
          <h2>{c.verificationResult}</h2>
          <div className={`result-status ${statusColors[result.status] || 'text-gray-600'}`}>
            {result.status === 'verified' ? (
              <CheckCircle2 size={32} />
            ) : (
              <XCircle size={32} />
            )}
            <h3>{result.status.replace(/_/g, ' ')}</h3>
            <p>{result.failureReason || ''}</p>
          </div>

          <div className="result-details">
            <div>
              <strong>{c.livenessStatus}</strong>
              <p>{result.livenessStatus}</p>
            </div>
            <div>
              <strong>{c.faceMatchStatus}</strong>
              <p>{result.faceMatchStatus}</p>
            </div>
            <div>
              <strong>{c.padStatus}</strong>
              <p>{result.padStatus}</p>
            </div>
          </div>

          <div className="actions">
            <button className="secondary" onClick={retry}>
              {c.retryVerification}
            </button>
          </div>
        </section>
      )}

      {/* History */}
      {history.length > 0 && (
        <section className="panel">
          <h2>{c.verificationHistory}</h2>
          <ul className="history-list">
            {history.map((event) => (
              <li key={event.id} className="history-item">
                <span>{event.event_type}</span>
                <span className={`status-pill ${event.verification_outcome}`}>
                  {event.verification_outcome}
                </span>
                <small>{new Date(event.created_at).toLocaleString()}</small>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
