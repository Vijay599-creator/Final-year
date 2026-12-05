import { useEffect, useState, type FormEvent } from 'react';
import { Download, ShieldCheck } from 'lucide-react';
import { api, cardPdf, unified } from './api';
import { CardQr } from './WorkflowQr';
import { DemoCardSharing } from './DemoCardSharing';
import { cardDate } from './SharedDemoCard';

type DownloadChallenge = { challengeId: string; demoCode: string };
type DownloadEvent = { id: number; occurredAt: string };

export function DemoCard({ endpoint, reference, name, familyReference, csrfToken }: {
  endpoint: string;
  reference: string | null;
  name: string;
  familyReference: string;
  csrfToken: string;
}) {
  const [challenge, setChallenge] = useState<DownloadChallenge | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [history, setHistory] = useState<DownloadEvent[] | null>(null);
  const [historyError, setHistoryError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);

  useEffect(() => {
    let current = true;
    void api<DownloadEvent[]>(endpoint + '/card/downloads').then(events => {
      if (current) {
        setHistory(events);
        setHistoryError('');
      }
    }).catch(() => {
      if (current) setHistoryError('Download history could not be loaded.');
    });
    return () => { current = false; };
  }, [endpoint, historyRevision]);

  async function start() {
    setBusy(true);
    setCode('');
    setError('');
    setNotice('');
    try {
      setChallenge(await api<DownloadChallenge>(endpoint + '/card/challenge', csrfToken, {}));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge || busy) return;
    setBusy(true);
    setError('');
    try {
      const blob = await cardPdf(endpoint + '/card/download', csrfToken, { challengeId: challenge.challengeId, code });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'bis-demo-card.pdf';
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setChallenge(null);
      setCode('');
      setNotice('Demo card PDF download started.');
      setHistoryRevision(value => value + 1);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {reference && <section className="case-section" aria-labelledby="demo-card-title">
        <div className="demo-card-preview">
          <span className="eyebrow"><ShieldCheck size={16} /> BIS Workflow Lab</span>
          <h2 id="demo-card-title">Demonstration card</h2>
          <strong>{name}</strong>
          <span>{familyReference}</span>
          <span className="card-reference">{reference}</span>
          <small>Synthetic record · No health benefit entitlement</small>
        </div>
        <button className="outline" disabled={busy} onClick={() => void start()}>
          {challenge ? 'Get new download code' : 'Get download code'}
        </button>
        {challenge && <form className="case-form" onSubmit={download}>
          <label htmlFor="card-otp">Download OTP</label>
          <input id="card-otp" value={code} onChange={event => setCode(event.target.value)}
            inputMode="numeric" autoComplete="off" maxLength={6} disabled={busy} required />
          <p className="field-note">Simulated download code <strong>{challenge.demoCode}</strong></p>
          <button className="primary" disabled={busy || !/^\d{6}$/.test(code)}><Download size={17} /> Download demo PDF</button>
        </form>}
        {notice && <p role="status" className="field-note">{notice}</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <DemoCardSharing endpoint={endpoint} csrfToken={csrfToken} />
        {unified && <CardQr endpoint={endpoint} csrfToken={csrfToken} />}
      </section>}
      <section className="case-section" aria-labelledby="download-history-title">
        <h3 id="download-history-title">Your download history</h3>
        {historyError ? <p role="alert">{historyError}{' '}
          <button className="text-button" onClick={() => setHistoryRevision(value => value + 1)}>Try again</button>
        </p> : history === null ? <p role="status">Loading download history…</p>
          : history.length === 0 ? <p className="muted">You have no downloads for this card.</p>
            : <ul aria-label="Recent PDF downloads" className="card-download-history">
              {history.map(event => <li key={event.id}>
                <time dateTime={event.occurredAt}>{cardDate.format(new Date(event.occurredAt))} IST</time>
              </li>)}
            </ul>}
      </section>
    </>
  );
}
