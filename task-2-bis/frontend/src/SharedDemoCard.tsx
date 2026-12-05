import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { sharedCard, type SharedCard } from './api';

export const cardDate = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});

export function SharedDemoCard() {
  const { hash } = useLocation();
  const token = hash.slice(1);
  const [card, setCard] = useState<SharedCard | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setCard(null);
    setUnavailable(false);
    if (!/^[a-zA-Z0-9_-]{43}$/.test(token)) {
      setUnavailable(true);
      return;
    }
    const controller = new AbortController();
    void sharedCard(token, controller.signal).then(setCard).catch(() => {
      if (!controller.signal.aborted) setUnavailable(true);
    });
    return () => controller.abort();
  }, [token]);

  return <section className="workspace-card">
    <h1>Shared demonstration card</h1>
    {unavailable ? <p role="status">This demo card link is unavailable. Ask the sender for a new link.</p> : card ? (
      <div className="demo-card-preview">
        <span className="eyebrow"><ShieldCheck size={16} /> BIS Workflow Lab</span>
        <strong>{card.name}</strong>
        <span className="card-reference">{card.reference}</span>
        <span>Issued {cardDate.format(new Date(card.issuedAt))} IST</span>
        <small>Synthetic record · No health benefit entitlement</small>
        <small>Link expires {cardDate.format(new Date(card.expiresAt))} IST</small>
      </div>
    ) : <p role="status">Opening the shared card…</p>}
  </section>;
}
