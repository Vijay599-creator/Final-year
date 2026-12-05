import { useEffect, useState } from 'react';
import { api } from './api';

type Audit = {
  events: { event: string; occurredAt: string; anchored: boolean }[];
  integrity: { isValid: boolean; status: string };
};
type Signal = { kind: string; count: number };

const signalNames: Record<string, string> = {
  SIGN_IN_REJECTED: 'Repeated unsuccessful sign-in checks',
  CARD_QR_REJECTED: 'Repeated rejected card scans',
  CARD_VOLUME: 'Unusual demonstration card volume',
};

export function CaseAudit({ endpoint }: { endpoint: string }) {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function check() {
    setBusy(true);
    setError('');
    try {
      setAudit(await api<Audit>(endpoint + '/audit'));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return <section className="case-section" aria-label="Audit integrity">
    <h3>Audit integrity</h3>
    <button className="outline" disabled={busy} onClick={() => void check()}>Verify audit chain</button>
    {audit && <>
      <p role="status">{audit.integrity.isValid ? 'MySQL hash chain verified.' : 'Audit chain status ' + audit.integrity.status}</p>
      {audit.events.length === 0 ? <p className="muted">No audit proofs were recorded for this case.</p>
        : <ul className="review-history">{audit.events.map(event => (
          <li key={event.event + event.occurredAt}>
            {event.event.replace(/^bis_/, '').replaceAll('_', ' ')} · {event.anchored ? 'Anchored' : 'Pending'}
          </li>
        ))}</ul>}
    </>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}

export function SecurityAlerts({ reviewer = false }: { reviewer?: boolean }) {
  const [signals, setSignals] = useState<Signal[] | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;
    setError('');
    void api<Signal[]>(reviewer ? '/sha/security-alerts' : '/operator/security-alerts').then(result => {
      if (current) setSignals(result);
    }).catch(error => {
      if (current) setError(error.message);
    });
    return () => { current = false; };
  }, [reviewer, revision]);

  return <section className="case-section" aria-label="Security monitoring">
    <h2>Security monitoring</h2>
    <p className="muted">Activity in the last hour. Review flags have no effect on application decisions.</p>
    <button className="outline" onClick={() => setRevision(value => value + 1)}>Refresh alerts</button>
    {error ? <p role="alert" className="error">{error}</p> : signals === null ? <p role="status">Checking activity…</p>
      : signals.length === 0 ? <p role="status">No activity reached the alert thresholds.</p>
      : <ul className="review-history">{signals.map(signal => (
        <li key={signal.kind}>{signalNames[signal.kind] ?? signal.kind} · {signal.count} events</li>
      ))}</ul>}
  </section>;
}
