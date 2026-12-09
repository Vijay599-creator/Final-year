import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { api } from './api';
import { fulfillmentLabels, type FulfillmentCard } from './fulfillment';

type View = {
  card: FulfillmentCard;
  canDeliver: boolean;
  history: { type: string; occurredAt: string; actor: string }[];
};
type Proof = { challengeId: string; demoCode: string | null; staffCode: string };
const events: Record<string, string> = { PRINT_QUEUED: 'Queued for printing', PRINTED: 'Printed',
  HANDED_OVER: 'Handed to delivery agent', DELIVERED: 'Receipt confirmed', DEACTIVATED: 'Card deactivated' };
const dateTime = new Intl.DateTimeFormat('en-IN', {
  day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit',
  timeZone: 'Asia/Kolkata', timeZoneName: 'short',
});

export function CardDelivery({ agency, csrfToken }: { agency: boolean; csrfToken: string }) {
  const { reference } = useParams();
  if (!reference || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(reference)) {
    return <section className="workspace-card"><h1>Card unavailable</h1></section>;
  }
  return <DeliveryForm key={reference} endpoint={(agency ? '/agency' : '/operator') + '/delivery/' + reference}
    back={agency ? '/agency' : '/operator/families'} csrfToken={csrfToken} />;
}

function DeliveryForm({ endpoint, back, csrfToken }: { endpoint: string; back: string; csrfToken: string }) {
  const [view, setView] = useState<View | null>(null);
  const [method, setMethod] = useState('OTP');
  const [proof, setProof] = useState<Proof | null>(null);
  const [receiverCode, setReceiverCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    api<View>(endpoint).then(result => { if (active) setView(result); })
      .catch((err: Error) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [endpoint]);

  function clearProof() {
    setProof(null);
    setReceiverCode('');
    setStaffCode('');
    setConfirmSample(false);
    setError('');
  }

  async function start() {
    clearProof();
    setBusy(true);
    try {
      setProof(await api<Proof>(endpoint + '/challenge', csrfToken, { method }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!proof || busy) return;
    setBusy(true);
    setError('');
    try {
      const outcome = await api<View>(endpoint + '/complete', csrfToken, {
        challengeId: proof.challengeId, receiverCode: receiverCode || null, staffCode, confirmSample,
      });
      setView(outcome);
      clearProof();
      setNotice('Demo card delivery recorded.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const ready = /^\d{6}$/.test(staffCode) && (method === 'OTP' ? /^\d{6}$/.test(receiverCode) : confirmSample);
  return (
    <section className="workspace-card member-ekyc">
      <Link className="help-link back" to={back}><ArrowLeft size={17} /> Back to {back === '/agency' ? 'agency workspace' : 'family search'}</Link>
      <h1>Demo card delivery</h1>
      {!view && !error && <p role="status">Loading card…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status" className="verified">{notice}</p>}
      {view && <>
        <div className="case-outcome">
          <div><h2>{view.card.memberName}</h2><p>{view.card.familyReference} · {view.card.district}</p>
            <p className="case-reference">{view.card.reference}</p></div>
          <strong>{view.card.status === 'DEACTIVATED' ? 'Deactivated' : fulfillmentLabels[view.card.status]}</strong>
        </div>
        <dl className="review-metadata">
          <div><dt>Demo receiver identity</dt><dd>{view.card.receiverReference}</dd></div>
          {view.card.agentName && <div><dt>Assigned agent</dt><dd>{view.card.agentName} · {view.card.agentContact}</dd></div>}
        </dl>
        {view.canDeliver ? <section className="case-section">
          <h2>Verify receipt</h2>
          <label className="method-label" htmlFor="delivery-method">Receiver verification method</label>
          <select id="delivery-method" value={method} disabled={busy}
            onChange={event => { setMethod(event.target.value); clearProof(); }}>
            <option value="OTP">Receiver OTP</option><option value="FINGERPRINT">Fingerprint simulation</option>
            <option value="IRIS">Iris simulation</option>
          </select>
          <div><button className="outline" disabled={busy} onClick={() => void start()}>
            {proof ? 'Get new verification' : 'Start receipt verification'}
          </button></div>
          {proof && <form className="case-form" onSubmit={complete}>
            {proof.demoCode ? <>
              <label htmlFor="delivery-receiver-code">Receiver OTP</label>
              <input id="delivery-receiver-code" value={receiverCode} onChange={event => setReceiverCode(event.target.value)}
                inputMode="numeric" autoComplete="off" maxLength={6} required disabled={busy} />
              <p className="field-note">Simulated receiver code <strong>{proof.demoCode}</strong></p>
            </> : <label className="check-field">
              <input type="checkbox" checked={confirmSample} onChange={event => setConfirmSample(event.target.checked)} />
              Confirm the simulated {method.toLowerCase()} check
            </label>}
            <label htmlFor="delivery-staff-code">Staff OTP</label>
            <input id="delivery-staff-code" value={staffCode} onChange={event => setStaffCode(event.target.value)}
              inputMode="numeric" autoComplete="off" maxLength={6} required disabled={busy} />
            <p className="field-note">Simulated staff code <strong>{proof.staffCode}</strong></p>
            <button className="primary" disabled={busy || !ready}><ShieldCheck size={18} /> Confirm delivery</button>
          </form>}
        </section> : view.card.status !== 'DELIVERED' && view.card.status !== 'DEACTIVATED' && (
          <p className="field-note">{back === '/agency' ? 'Agency delivery opens after handover.' : 'Follow this card in the agency workflow.'}</p>
        )}
        {view.history.length > 0 && <section className="case-section">
          <h2>Fulfillment history</h2>
          <ol className="review-history">{view.history.map(event => (
            <li key={event.type + event.occurredAt}><strong>{events[event.type] ?? event.type}</strong>
              <span>{event.actor} · <time dateTime={event.occurredAt}>{dateTime.format(new Date(event.occurredAt))}</time></span></li>
          ))}</ol>
        </section>}
      </>}
    </section>
  );
}
