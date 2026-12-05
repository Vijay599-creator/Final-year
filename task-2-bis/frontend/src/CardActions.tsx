import { useRef, useState, type FormEvent } from 'react';
import { Search, ShieldAlert } from 'lucide-react';
import { api } from './api';

const reasons = {
  DECEASED: 'Deceased',
  DUPLICATE_RECORD: 'Duplicate record',
  ELIGIBILITY_EXPIRED: 'Eligibility expired',
  OTHER_SCHEME: 'Eligible under another scheme',
  IMPERSONATION: 'Impersonation',
} as const;
const lookups = {
  FAMILY_ID: 'Family ID',
  IDENTITY: 'Synthetic identity',
  CARD_REFERENCE: 'Demo card ID',
} as const;
type Reason = keyof typeof reasons;
type Lookup = keyof typeof lookups;
type Card = {
  reference: string;
  status: 'ACTIVE' | 'DEACTIVATED';
  memberName: string;
  identityReference: string;
  familyReference: string;
  district: string;
  state: string;
  deactivation: {
    reason: Reason;
    remarks: string;
    identityDisposition: 'LOCKED' | 'RETAINED' | null;
    reviewer: string;
    occurredAt: string;
  } | null;
};
const dateTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata', timeZoneName: 'short',
});

export function CardActions({ csrfToken }: { csrfToken: string }) {
  const confirmation = useRef<HTMLDialogElement>(null);
  const [by, setBy] = useState<Lookup>('FAMILY_ID');
  const [query, setQuery] = useState('');
  const [cards, setCards] = useState<Card[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [reason, setReason] = useState<Reason | ''>('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const available = cards?.filter(card => card.status === 'ACTIVE') ?? [];
  const canSelect = available.slice(0, 50);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const values = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    setSelected([]);
    setCards(null);
    try {
      const filters = new URLSearchParams({ scheme: String(values.get('scheme')), by, query: query.trim() });
      setCards(await api<Card[]>('/sha/card-actions?' + filters));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    if (busy || !reason || !selected.length || !remarks.trim()) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const updated = await api<Card[]>('/sha/card-actions/deactivate', csrfToken, {
        cards: selected, reason, remarks: remarks.trim(), confirmed: true,
      });
      setCards(previous => previous?.map(card => updated.find(item => item.reference === card.reference) ?? card) ?? updated);
      setNotice(updated.length === 1 ? 'One demo card deactivated.' : updated.length + ' demo cards deactivated.');
      setSelected([]);
      setReason('');
      setRemarks('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      confirmation.current?.close();
      setBusy(false);
    }
  }

  return (
    <section className="review-body card-actions">
      <h2>Card actions</h2>
      <p className="muted">Find demo cards in your assigned state to review their status or deactivate them.</p>
      <form className="review-search" onSubmit={search}>
        <label>Scheme<select name="scheme"><option value="PMJAY">PMJAY</option></select></label>
        <label>Search by<select value={by} onChange={event => { setBy(event.target.value as Lookup); setQuery(''); }}>
          {Object.entries(lookups).map(([key, label]) => <option value={key} key={key}>{label}</option>)}
        </select></label>
        <label className="review-query">Search value<input value={query} onChange={event => setQuery(event.target.value)}
          placeholder={by === 'FAMILY_ID' ? 'DEMO-FAM-001' : by === 'IDENTITY' ? 'DEMO-ID-001' : 'Enter a demo card reference'}
          maxLength={80} required /></label>
        <button className="outline" disabled={busy || !query.trim()}><Search size={17} /> Search cards</button>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="field-note agency-notice">{notice}</p>}
      {busy && !cards && <p role="status" className="field-note">Loading cards…</p>}
      {cards?.length === 0 && <p className="muted">No matching demo cards.</p>}
      {cards && cards.length > 0 && <>
        {available.length > 0 && <label className="card-action-selection">
          <input type="checkbox" disabled={busy} checked={selected.length === canSelect.length}
            onChange={event => setSelected(event.target.checked ? canSelect.map(card => card.reference) : [])} />
          Select all active cards{available.length > 50 ? ' (up to 50)' : ''}
        </label>}
        <ul className="agency-cards">
          {cards.map(card => <li key={card.reference} className="agency-card-row card-action-row">
            {card.status === 'ACTIVE' && <input type="checkbox" aria-label={'Select card for ' + card.memberName}
              checked={selected.includes(card.reference)} disabled={busy || (selected.length >= 50 && !selected.includes(card.reference))}
              onChange={event => setSelected(current => event.target.checked
                ? [...current, card.reference] : current.filter(reference => reference !== card.reference))} />}
            <div>
              <strong>{card.memberName}</strong>
              <span className="review-row-ref">{card.familyReference} · {card.district}, {card.state}</span>
              <span className="review-row-ref">{card.identityReference} · {card.reference}</span>
              {card.deactivation && <div className="card-action-history">
                <strong>{reasons[card.deactivation.reason]}</strong><p>{card.deactivation.remarks}</p>
                <p className="review-row-ref">{card.deactivation.reviewer} · <time dateTime={card.deactivation.occurredAt}>
                  {dateTime.format(new Date(card.deactivation.occurredAt))}
                </time></p>
                {card.deactivation.identityDisposition && <p className="field-note">
                  Synthetic identity {card.deactivation.identityDisposition.toLowerCase()}
                </p>}
              </div>}
            </div>
            <strong className={card.status === 'ACTIVE' ? 'card-status-active' : 'card-status-off'}>
              {card.status === 'ACTIVE' ? 'Active' : 'Deactivated'}
            </strong>
          </li>)}
        </ul>
        {selected.length > 0 && <form className="case-form" onSubmit={event => { event.preventDefault(); confirmation.current?.showModal(); }}>
          <label htmlFor="card-action-reason">Deactivation reason</label>
          <select id="card-action-reason" value={reason} disabled={busy} required onChange={event => setReason(event.target.value as Reason)}>
            <option value="">Choose a reason</option>
            {Object.entries(reasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <label htmlFor="card-action-remarks">Deactivation remarks</label>
          <textarea id="card-action-remarks" rows={3} maxLength={500} value={remarks} disabled={busy} required
            onChange={event => setRemarks(event.target.value)} />
          <button className="outline" disabled={busy || !reason || !remarks.trim()}>Review deactivation</button>
        </form>}
      </>}
      <dialog ref={confirmation} className="deactivation-dialog" aria-labelledby="deactivation-title"
        aria-describedby="deactivation-impact" onCancel={event => { if (busy) event.preventDefault(); }}>
        <ShieldAlert size={22} aria-hidden="true" />
        <h2 id="deactivation-title">Deactivate {selected.length} {selected.length === 1 ? 'demo card' : 'demo cards'}?</h2>
        <p id="deactivation-impact" className="muted">Deactivation ends card download, shared link and fulfillment access for the selected cards.</p>
        {reason && <p className="field-note">{reasons[reason]}</p>}
        <ul>{cards?.filter(card => selected.includes(card.reference)).map(card => <li key={card.reference}>{card.memberName}</li>)}</ul>
        <div className="deactivation-buttons">
          <button className="outline" type="button" disabled={busy} autoFocus onClick={() => confirmation.current?.close()}>Cancel</button>
          <button className="deactivate-button" type="button" disabled={busy} onClick={() => void deactivate()}>
            {busy ? 'Deactivating…' : 'Deactivate selected cards'}
          </button>
        </div>
      </dialog>
    </section>
  );
}
