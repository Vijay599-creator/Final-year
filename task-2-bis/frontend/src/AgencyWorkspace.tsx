import { useEffect, useState, type FormEvent } from 'react';
import { Download, LogOut, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api, apiPath } from './api';
import { fulfillmentLabels, todayInIndia, type FulfillmentCard, type FulfillmentStatus } from './fulfillment';

type Batch = { reference: string; district: string; printedOn: string | null; cardCount: number; activeCardCount: number };
type Queue = {
  cards: FulfillmentCard[];
  printBatches: Batch[];
  agents: { reference: string; name: string; contactReference: string }[];
};

export function AgencyWorkspace({ csrfToken, signingOut, logoutError, onLogout }: {
  csrfToken: string; signingOut: boolean; logoutError: string; onLogout: () => void;
}) {
  const [data, setData] = useState<Queue | null>(null);
  const [stage, setStage] = useState<FulfillmentStatus>('READY');
  const [selected, setSelected] = useState<string[]>([]);
  const [filters, setFilters] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api<Queue>('/agency/workspace' + filters).then(result => { if (active) setData(result); })
      .catch((err: Error) => { if (active) setError(err.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [filters, revision]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setFilters('?' + new URLSearchParams({
      district: String(values.get('district')).trim(),
      familyReference: String(values.get('familyReference')).trim(),
    }).toString());
    setBusy(true);
    setError('');
    setNotice('');
    setSelected([]);
    setRevision(value => value + 1);
  }

  async function act(endpoint: string, payload: unknown, next: FulfillmentStatus, success: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api<{ reference: string } | undefined>(endpoint, csrfToken, payload);
      setNotice(result ? success + ' ' + result.reference : success);
      setSelected([]);
      setStage(next);
      setRevision(value => value + 1);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const rows = data?.cards.filter(card => card.status === stage) ?? [];
  const selectable = stage === 'READY' || stage === 'PRINTED';
  const today = todayInIndia();

  return (
    <section className="workspace-card reviewer-workspace">
      <div className="reviewer-header">
        <div><p className="eyebrow">Demo card fulfillment</p><h1>Agency workspace</h1></div>
        <button className="outline" disabled={busy || signingOut} onClick={onLogout}>
          <LogOut size={17} /> {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <form className="review-search" onSubmit={search}>
        <label>District<input name="district" placeholder="Gurugram" maxLength={48} /></label>
        <label>Family reference<input name="familyReference" placeholder="DEMO-FAM-001" maxLength={32} /></label>
        <button className="outline" disabled={busy}><Search size={17} /> Search cards</button>
      </form>
      <div className="agency-view" aria-label="Card fulfillment statuses">
        {(Object.entries(fulfillmentLabels) as [FulfillmentStatus, string][]).map(([value, label]) => (
          <button key={value} type="button" aria-pressed={stage === value} disabled={busy}
            onClick={() => { setStage(value); setSelected([]); }}>{label}</button>
        ))}
      </div>
      {busy && <p className="field-note" role="status">Loading fulfillment records…</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="field-note agency-notice" role="status">{notice}</p>}
      <section className="review-body">
        <h2>{fulfillmentLabels[stage]} cards</h2>
        {!busy && data && rows.length === 0 && <p className="muted">No cards at this stage.</p>}
        <ul className="agency-cards">
          {rows.map(card => <li key={card.reference} className="agency-card-row">
            {selectable && <input type="checkbox" aria-label={'Select ' + card.memberName}
              checked={selected.includes(card.reference)} disabled={busy || (selected.length >= 50 && !selected.includes(card.reference))}
              onChange={event => setSelected(current => event.target.checked
                ? [...current, card.reference] : current.filter(value => value !== card.reference))} />}
            <div>
              <strong>{card.memberName}</strong><span className="review-row-ref">{card.familyReference} · {card.district}</span>
              {card.agentName && <span className="review-row-ref">Agent {card.agentName} · {card.agentContact}</span>}
              {card.handedOverOn && <span className="review-row-ref">Handover {card.handedOverOn} · {card.handoverBatch}</span>}
            </div>
            <Link className="help-link" to={'/agency/delivery/' + card.reference} aria-label={'Open fulfillment for ' + card.memberName}>
              {stage === 'HANDED_OVER' ? 'Verify delivery' : 'View card'}
            </Link>
          </li>)}
        </ul>
        {stage === 'READY' && rows.length > 0 && (
          <button className="outline" disabled={busy || !selected.length}
            onClick={() => void act('/agency/printing-batches', { cards: selected }, 'QUEUED', 'Print batch created.')}>
            Create print batch
          </button>
        )}
        {stage === 'PRINTED' && rows.length > 0 && (
          <form className="review-search handover-form" onSubmit={event => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            void act('/agency/handover-batches', {
              cards: selected, agentReference: form.get('agentReference'), handedOverOn: form.get('handedOverOn'),
            }, 'HANDED_OVER', 'Handover recorded.');
          }}>
            <label>Demo delivery agent<select name="agentReference" required defaultValue="">
              <option value="" disabled>Select an agent</option>
              {data?.agents.map(agent => <option value={agent.reference} key={agent.reference}>
                {agent.name} · {agent.contactReference}
              </option>)}
            </select></label>
            <label>Handover date<input type="date" name="handedOverOn" max={today} defaultValue={today} required /></label>
            <button className="outline" disabled={busy || !selected.length}>Confirm handover</button>
          </form>
        )}
      </section>
      <section className="review-body agency-batches">
        <h2>Print batches</h2>
        {!busy && data?.printBatches.length === 0 && <p className="muted">Create a batch from cards ready for printing.</p>}
        {data?.printBatches.map(batch => (
          <article key={batch.reference} className="agency-batch">
            <strong>{batch.district} · {batch.cardCount} {batch.cardCount === 1 ? 'card' : 'cards'}</strong>
            <p className="case-reference">{batch.reference}</p>
            {batch.activeCardCount !== batch.cardCount && <p className="field-note">
              {batch.activeCardCount} of {batch.cardCount} cards active
            </p>}
            {batch.activeCardCount > 0 && <a className="help-link" href={apiPath('/agency/printing-batches/' + batch.reference + '/export')} download>
              <Download size={16} /> Export batch CSV
            </a>}
            {batch.printedOn ? <p className="field-note">Printed {batch.printedOn}</p> : batch.activeCardCount > 0 && (
              <form className="review-search" onSubmit={event => {
                event.preventDefault();
                const printedOn = new FormData(event.currentTarget).get('printedOn');
                void act('/agency/printing-batches/' + batch.reference + '/printed', { printedOn }, 'PRINTED', 'Print date recorded.');
              }}>
                <label>Print date<input type="date" name="printedOn" defaultValue={today} max={today} required /></label>
                <button className="outline" disabled={busy}>Mark printed</button>
              </form>
            )}
          </article>
        ))}
      </section>
    </section>
  );
}
