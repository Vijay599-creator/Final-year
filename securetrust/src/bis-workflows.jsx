import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, CheckCircle2, Download, Fingerprint, QrCode, ScanFace, Search, Share2, ShieldCheck, ShieldAlert, UserCheck } from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { supabase } from './integrations/supabase/client';
import { security, securityError } from './security-api';
import { useCopy } from './lang';

export const staffRoles = ['hospital', 'csc', 'agency'];
export const dateFmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata', timeZoneName: 'short' });
export const fmtDate = (v) => v ? dateFmt.format(new Date(v)) : '—';

export const requestStatusLabel = {
  pending_isa: 'Pending ISA review',
  pending_sha: 'Pending SHA review',
  auto_approved: 'Auto-approved',
  approved: 'Approved',
  rejected: 'Rejected',
  isa_recommended_rejection: 'ISA recommended rejection — awaiting SHA',
};
export const requestKindLabel = { ekyc: 'Beneficiary e-KYC', identity_link: 'Identity link', family_addition: 'Family addition' };
export const ekycStatusLabel = { identified: 'Identified', pending_review: 'Pending review', verified: 'Verified', rejected: 'Rejected' };
export const fulfillmentLabel = { ready: 'Ready for printing', queued: 'Queued for printing', printed: 'Printed', handed_over: 'Handed over', delivered: 'Delivered' };
export const deactivationReasons = {
  deceased: 'Deceased',
  duplicate_record: 'Duplicate record',
  eligibility_expired: 'Eligibility expired',
  other_scheme: 'Eligible under another scheme',
  impersonation: 'Impersonation',
};

export function useRows(query, deps) {
  const [state, set] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    let active = true;
    set({ loading: true, data: null, error: null });
    query().then(({ data, error }) => { if (active) set({ loading: false, data, error }); }).catch(() => { if (active) set({ loading: false, data: null, error: true }); });
    return () => { active = false; };
  }, deps);
  return state;
}
export function Feedback({ state }) {
  const c = useCopy();
  if (state.loading) return <p role="status">{c.loading}</p>;
  if (state.error) return <p className="error" role="alert">{c.loadError}</p>;
  return null;
}
export function useActions(refresh) {
  const c = useCopy();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function act(action, target = null, value = null) {
    setPending(true); setError('');
    try {
      const { data, error: e } = await supabase.rpc('st_act', { action, target, value });
      if (e) throw e;
      refresh();
      return data;
    } catch (e) {
      setError(e.message === 'Ticket limit reached' ? c.ticketLimit : (e.message || c.actionError));
      return null;
    } finally { setPending(false); }
  }
  return { act, pending, error, setError };
}
export function ActionsError({ error }) { return error ? <p className="error" role="alert">{error}</p> : null; }

export function IdentityComparison({ source, verified }) {
  const c = useCopy();
  const fields = [[c.fieldName, 'full_name'], [c.fieldGender, 'gender'], [c.fieldBirthYear, 'birth_year']];
  return (
    <div className="table-wrap">
      <table className="bis-table">
        <thead><tr><th scope="col">{c.fieldName === 'Name' ? 'Field' : 'क्षेत्र'}</th><th scope="col">{c.sourceRecord}</th><th scope="col">{c.verifiedSample}</th></tr></thead>
        <tbody>{fields.map(([label, key]) => (
          <tr key={key}>
            <th scope="row">{label}</th>
            <td>{source[key] ?? '—'}</td>
            <td className={String(source[key] ?? '') !== String(verified[key] ?? '') ? 'case-difference' : ''}>{verified[key] ?? '—'}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function computeScore(source, verified) {
  let score = 0;
  if (source.full_name && verified.full_name && source.full_name.trim().toLowerCase() === verified.full_name.trim().toLowerCase()) score += 50;
  if (source.gender && verified.gender && source.gender === verified.gender) score += 30;
  if (source.birth_year && verified.birth_year && Number(source.birth_year) === Number(verified.birth_year)) score += 20;
  return score;
}

export function MemberEkyc({ beneficiary, member, role, card, ownerMobile, back, refresh }) {
  const c = useCopy();
  const ekycMethods = { OTP: c.ekycIdentityOtp, FINGERPRINT: c.ekycFingerprint, IRIS: c.ekycIris, FACE: c.ekycFace };
  const [method, setMethod] = useState('OTP');
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [operatorCode, setOperatorCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [verified, setVerified] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [useSamplePortrait, setUseSamplePortrait] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { act, pending } = useActions(refresh);

  const requests = useRows(() => supabase.from('st_requests').select('*').eq('member_id', member.id).order('submitted_at', { ascending: false }).limit(5), [member.id]);
  const latest = requests.data?.[0] || null;
  const score = computeScore(member, member);

  function start() {
    setBusy(true); setError(''); setVerified(false); setCode(''); setOperatorCode(''); setConfirmSample(false);
    const demoCode = String(Math.floor(100000 + Math.random() * 900000));
    const opCode = staffRoles.includes(role) ? String(Math.floor(100000 + Math.random() * 900000)) : null;
    setChallenge({ demoCode: method === 'OTP' ? demoCode : null, operatorCode: opCode });
    setBusy(false);
  }
  function verify(event) {
    event.preventDefault();
    if (!challenge) return;
    const identityOk = method === 'OTP' ? code === challenge.demoCode : confirmSample;
    const operatorOk = !challenge.operatorCode || operatorCode === challenge.operatorCode;
    if (!identityOk || !operatorOk) { setError(c.ekycMismatch); return; }
    setVerified(true); setCode(''); setOperatorCode('');
  }
  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    const id = await act('ekyc_submit', beneficiary.id, JSON.stringify({
      member_id: member.id, method, pin_code: pinCode, consent, sample_portrait: useSamplePortrait,
      score, auto_threshold: 80,
    }));
    setBusy(false);
    if (id) { setNotice(c.ekycSubmit); setChallenge(null); setVerified(false); }
  }
  const identityReady = method === 'OTP' ? /^\d{6}$/.test(code) : confirmSample;
  const operatorReady = !challenge?.operatorCode || /^\d{6}$/.test(operatorCode);

  return (
    <div>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> {c.ekycBack}</button>
      <section className="panel">
        <span className="pill">{c.ekycTitle}</span>
        <h2>{member.full_name}</h2>
        <p className="muted">{beneficiary.reference} · {member.relationship} · {beneficiary.locality_type} · {beneficiary.locality || beneficiary.district}, {beneficiary.district}</p>
        <p>{c.ekycMethod}: <strong>{ekycStatusLabel[member.ekyc_status] || member.ekyc_status}</strong>{member.verified_at ? ` · ${c.ekycVerified} ${fmtDate(member.verified_at)}` : ''}</p>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
        {latest && (
          <div className="case-outcome">
            <div>
              <p className="eyebrow">{c.detailRequests}</p>
              <h3>{requestStatusLabel[latest.status] || latest.status}</h3>
              <p className="case-reference">{latest.id}</p>
              <p className="field-note">{c.ekycNote}</p>
            </div>
            {latest.score !== null && <div className="score"><strong>{latest.score}%</strong><span>{c.ekycMethod}</span></div>}
          </div>
        )}
        {!latest || latest.status === 'rejected' ? (
          <>
            <h3>{c.ekycVerify}</h3>
            <div className="stack">
              <label>{c.ekycMethod}
                <select value={method} disabled={busy || pending} onChange={e => { setMethod(e.target.value); setChallenge(null); setVerified(false); setError(''); }}>
                  {Object.entries(ekycMethods).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <div className="actions">
                <button className="secondary" disabled={busy || pending} onClick={start}>{challenge ? c.ekycNew : c.ekycStart}</button>
              </div>
              {verified && <p className="verified field-note" role="status">{c.ekycVerified}</p>}
              {challenge && !verified && (
                <form className="stack" onSubmit={verify}>
                  {method === 'OTP' ? (
                    <>
                      <label>{c.ekycCodeLabel}<input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} maxLength={6} inputMode="numeric" autoComplete="off" required /></label>
                      <p className="field-note">{c.ekycSimulated} <strong>{challenge.demoCode}</strong></p>
                    </>
                  ) : (
                    <label className="check-field"><input type="checkbox" checked={confirmSample} onChange={e => setConfirmSample(e.target.checked)} /> {c.ekycConfirm}</label>
                  )}
                  {challenge.operatorCode && (
                    <>
                      <label>{c.operatorEkycOtp}<input value={operatorCode} onChange={e => setOperatorCode(e.target.value.replace(/\D/g, ''))} maxLength={6} inputMode="numeric" autoComplete="off" required /></label>
                      <p className="field-note">{c.ekycSimulated} <strong>{challenge.operatorCode}</strong></p>
                    </>
                  )}
                  <button className="primary" disabled={busy || !identityReady || !operatorReady}>{c.ekycVerify}</button>
                </form>
              )}
            </div>
            {verified && (
              <div>
                <h3>{c.ekycVerify}</h3>
                <IdentityComparison source={member} verified={member} />
                <p className="field-note">{c.ekycNote} <strong>{score}%</strong></p>
                <form className="stack" onSubmit={submit}>
                  <label>{c.ekycPin}<input value={pinCode} onChange={e => setPinCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" maxLength={6} placeholder="411001" required /></label>
                  <label className="check-field"><input type="checkbox" checked={useSamplePortrait} onChange={e => setUseSamplePortrait(e.target.checked)} /> {c.ekycPortrait}</label>
                  <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> {c.ekycConsent}</label>
                  <button className="primary" disabled={busy || pending || !/^\d{6}$/.test(pinCode) || !consent || !useSamplePortrait}>{c.ekycSubmit}</button>
                </form>
              </div>
            )}
          </>
        ) : (
          <p className="muted">{c.ekycInProgress}</p>
        )}
        {card && member.ekyc_status === 'verified' && (
          <div>
            <h3>{c.ekycCard}</h3>
            <CardDownload beneficiary={{ ...beneficiary, owner_mobile: ownerMobile || null }} card={card} role={role} refresh={refresh} />
          </div>
        )}
      </section>
    </div>
  );
}

export function CardDownload({ beneficiary, card, role, refresh }) {
  const c = useCopy();
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [qr, setQr] = useState(null);
  const [share, setShare] = useState(null);
  const [historyRevision, setHistoryRevision] = useState(0);
  const history = useRows(() => supabase.from('st_card_downloads').select('id,downloaded_at').eq('card_id', card.id).order('downloaded_at', { ascending: false }).limit(20), [card.id, historyRevision]);
  useEffect(() => {
    if (!qr) return;
    const timer = window.setTimeout(() => setQr(null), Math.max(0, Date.parse(qr.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [qr]);
  const inactive = card.status === 'deactivated' || card.revoked_at ? c.cardInactive : new Date(card.expires_at) <= new Date() ? c.cardExpired : '';

  async function start() {
    setBusy(true); setError(''); setNotice(''); setCode('');
    try {
      const mobile = beneficiary.owner_mobile || null;
      if (mobile) {
        await security('mobile_otp_send', { mobile });
        setChallenge({ mobile, demo: false });
      } else {
        const demoCode = String(Math.floor(100000 + Math.random() * 900000));
        setChallenge({ mobile: null, demoCode });
      }
    } catch (e) { setError(securityError(e)); }
    finally { setBusy(false); }
  }
  async function download(event) {
    event.preventDefault();
    if (!challenge || busy) return;
    setBusy(true); setError('');
    try {
      if (challenge.mobile) {
        await security('mobile_otp_verify', { mobile: challenge.mobile, code, purpose: 'card_download' });
      } else if (code !== challenge.demoCode) {
        throw new Error(c.downloadMismatch);
      }
      const { error: rpcError } = await supabase.rpc('st_card_download', { p_card: card.id });
      if (rpcError) throw rpcError;
      const { jsPDF } = await import('jspdf');
      const doc = new jsPDF();
      doc.setTextColor('#153f69'); doc.setFontSize(22); doc.text('PM-JAY SecureTrust', 20, 25);
      doc.setFontSize(14); doc.text('TEST CARD - NOT PROOF OF COVERAGE', 20, 37);
      doc.setTextColor('#202925'); doc.setFontSize(11);
      doc.text([beneficiary.full_name, `${beneficiary.district}, ${beneficiary.state}`, beneficiary.reference, `Card ID: ${card.id}`, `Expires: ${new Date(card.expires_at).toISOString().slice(0, 10)}`, 'Independent demonstration. Not a government service.'], 20, 56);
      if (qr) doc.addImage(qr.image, 'PNG', 18, 95, 42, 42);
      doc.save(`securetrust-test-${card.id}.pdf`);
      setChallenge(null); setCode('');
      setNotice(c.downloadStarted);
      setHistoryRevision(v => v + 1);
      refresh();
    } catch (e) { setError(securityError(e)); }
    finally { setBusy(false); }
  }
  async function generateQr() {
    setBusy(true); setError('');
    try {
      const { data, error: e } = await supabase.rpc('st_card_token', { card: card.id });
      if (e || typeof data !== 'string') throw new Error(c.qrGenerateError);
      const url = new URL('/verify', location.origin); url.hash = data;
      setQr({ href: url.href, image: await QRCode.toDataURL(url.href, { width: 340, margin: 3, errorCorrectionLevel: 'M' }), expiresAt: new Date(Date.now() + 5 * 60000).toISOString() });
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function createShare() {
    setBusy(true); setError(''); setNotice('');
    try {
      const { data, error: e } = await supabase.rpc('st_card_share_create', { p_card: card.id });
      if (e || typeof data !== 'string') throw new Error(c.shareLinkError);
      const url = new URL('/shared-card', location.origin); url.hash = data;
      setShare({ url: url.href, expiresAt: new Date(Date.now() + 10 * 60000).toISOString() });
      refresh();
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  async function copyShare() {
    try { await navigator.clipboard.writeText(share.url); setNotice(c.shareCopied); }
    catch { setNotice(c.shareManual); }
  }
  async function shareLink() {
    setNotice('');
    try { await navigator.share({ title: 'BIS Workflow Lab demonstration card', url: share.url }); }
    catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) setNotice(c.shareManual);
    }
  }

  return (
    <div className="card-tools">
      <div className="test-card">
        <small>SECURETRUST · TEST CARD</small>
        <strong>{beneficiary.full_name}</strong>
        <span>{beneficiary.state} · {inactive || c.cardActive}</span>
        <span>{c.cardToolsNotProof}</span>
      </div>
      <p className="muted">{c.cardToolsIssued}</p>
      {!inactive && (
        <>
          <div className="actions">
            <button className="secondary" disabled={busy} onClick={generateQr}>{c.cardToolsGenerate}</button>
            <button className="secondary" disabled={busy} onClick={start}>{challenge ? c.sendDownloadCode : c.sendDownloadCode}</button>
          </div>
          {challenge && (
            <form className="stack" onSubmit={download}>
              <label>{c.downloadCodeLabel}<input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
              {challenge.demoCode && <p className="field-note">{c.cardDownloadDemoNote} <strong>{challenge.demoCode}</strong></p>}
              {challenge.mobile && <p className="field-note">{c.cardDownloadNote}</p>}
              <button className="primary" disabled={busy || !/^\d{6}$/.test(code)}><Download size={16} /> {c.downloadCard}</button>
            </form>
          )}
          {qr && (
            <div className="qr" role="status">
              <img src={qr.image} width="170" height="170" alt={c.cardToolsQrAlt} />
              <p className="field-note">{c.qrExpires.replace('{time}', new Date(qr.expiresAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', timeZoneName: 'short' }))}</p>
              <a href={qr.href} target="_blank" rel="noopener noreferrer">{c.qrOpenVerify}</a>
            </div>
          )}
          <div className="share-box">
            <h4>{c.shareNative}</h4>
            <p className="muted">{c.shareExpires.replace('{time}', fmtDate(share?.expiresAt || new Date(Date.now() + 10 * 60000)))}</p>
            <button className="secondary" disabled={busy} onClick={createShare}>{c.shareCreate}</button>
            {share && (
              <>
                <label>{c.shareCreate}<input value={share.url} readOnly onFocus={e => e.target.select()} /></label>
                <p className="field-note">{c.shareExpires.replace('{time}', fmtDate(share.expiresAt))}</p>
                <div className="actions">
                  <button className="secondary" onClick={copyShare}>{c.shareCopied}</button>
                  {typeof navigator.share === 'function' && <button className="secondary" onClick={shareLink}><Share2 size={16} /> {c.shareNative}</button>}
                </div>
              </>
            )}
          </div>
        </>
      )}
      {notice && <p role="status" className="field-note">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <h4>{c.downloadHistory}</h4>
      {history.error ? (
        <p role="alert" className="error">{c.downloadHistoryError}{' '}
          <button type="button" className="secondary" onClick={() => setHistoryRevision(v => v + 1)}>{c.tryAgain}</button>
        </p>
      ) : <Feedback state={history} />}
      {history.data?.length === 0 && <p className="muted">{c.downloadHistoryEmpty}</p>}
      {history.data?.map(d => <p key={d.id} className="field-note"><time dateTime={d.downloaded_at}>{fmtDate(d.downloaded_at)}</time></p>)}
    </div>
  );
}

export function SharedCard() {
  const c = useCopy();
  const token = location.hash.slice(1);
  const [card, setCard] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    if (!/^[a-f0-9]{64}$/.test(token)) { setUnavailable(true); return; }
    supabase.rpc('st_shared_card', { p_token: token }).then(({ data, error }) => {
      if (!active) return;
      if (error || !data) setUnavailable(true); else setCard(data);
    });
    return () => { active = false; };
  }, [token]);
  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span/>{c.sharedLabel}</p>
      <h1>{c.sharedTitle}</h1>
      <section className="panel">
        {unavailable ? <p role="status">{c.sharedUnavailable}</p> : card ? (
          <div className="test-card">
            <small><ShieldCheck size={14} /> {c.sharedLab}</small>
            <strong>{card.name}</strong>
            <span>{card.reference}</span>
            <span>{c.detailUpdated.replace('{date}', fmtDate(card.issued_at))}</span>
            <small>{c.sharedNotProof}</small>
            <small>{c.shareExpires.replace('{time}', fmtDate(card.expires_at))}</small>
          </div>
        ) : <p role="status">{c.loading}</p>}
      </section>
    </main>
  );
}

const demoStatusLabel = {
  isa_status: { pending: 'Pending ISA review', recommended: 'Recommended by ISA', returned: 'Returned by ISA', rejection_recommended: 'Rejection recommended by ISA' },
  sha_status: { not_started: 'Not started', pending: 'Pending SHA decision', approved: 'Approved by SHA', rejected: 'Rejected by SHA' },
  card_status: { not_generated: 'Not generated', generated: 'Generated', deactivated: 'Deactivated' },
  printing_status: { not_started: 'Not started', queued: 'Queued for printing', printed: 'Printed' },
  distribution_status: { not_started: 'Not started', handed_over: 'Handed over to agency', delivered: 'Delivered' },
};

export function DemoCardStatus() {
  const c = useCopy();
  const [scheme, setScheme] = useState('pmjay');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  async function lookup(event) {
    event.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      const tracking = code.trim().toUpperCase();
      if (!/^DEMO-[A-F0-9]{32}$/.test(tracking)) throw new Error(c.demoInvalid);
      const { data, error: rpcError } = await supabase.rpc('lookup_demo_card_status', { p_scheme: scheme, p_tracking_code: tracking });
      if (rpcError) throw rpcError;
      if (!data || !data.length) throw new Error(c.demoNotFound);
      setResult(data[0]);
    } catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }
  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span/>{c.demoLabel}</p>
      <h1>{c.demoTitle}</h1>
      <section className="panel">
        <p className="muted">{c.demoNote}</p>
        <form className="stack" onSubmit={lookup}>
          <label>{c.demoScheme}
            <select value={scheme} onChange={e => setScheme(e.target.value)}>
              <option value="pmjay">{c.demoPmjay}</option>
              <option value="state_sponsored">{c.demoState}</option>
            </select>
          </label>
          <label>{c.demoCodeLabel}
            <input type="text" autoComplete="off" spellCheck={false} placeholder={c.demoPlaceholder} value={code} onChange={e => setCode(e.target.value)} required />
          </label>
          <button className="primary" disabled={busy}><Search size={16} />{busy ? c.loading : c.demoCheck}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {result && (
          <div className="demo-status-result">
            <h2>{c.demoTitle}</h2>
            <dl className="detail-list">
              <div><dt>{c.demoScheme}</dt><dd>{result.scheme === 'pmjay' ? c.demoPmjay : c.demoState}</dd></div>
              <div><dt>{c.detailIsaReview}</dt><dd>{demoStatusLabel.isa_status[result.isa_status] || result.isa_status}</dd></div>
              <div><dt>{c.detailShaDecision}</dt><dd>{demoStatusLabel.sha_status[result.sha_status] || result.sha_status}</dd></div>
              <div><dt>{c.cardStatusCard}</dt><dd>{demoStatusLabel.card_status[result.card_status] || result.card_status}</dd></div>
              <div><dt>{c.agencyMarkPrinted}</dt><dd>{demoStatusLabel.printing_status[result.printing_status] || result.printing_status}</dd></div>
              <div><dt>{c.deliveryTitle}</dt><dd>{demoStatusLabel.distribution_status[result.distribution_status] || result.distribution_status}</dd></div>
            </dl>
          </div>
        )}
      </section>
    </main>
  );
}

export function OperatorEkyc({ profile, refresh }) {
  const c = useCopy();
  const [challenge, setChallenge] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { act, pending } = useActions(refresh);
  const verified = Boolean(profile?.ekyc_verified_at);
  async function sendCode() {
    setBusy(true); setError(''); setCode('');
    setChallenge({ demoCode: String(Math.floor(100000 + Math.random() * 900000)) });
    setBusy(false);
  }
  async function verify(event) {
    event.preventDefault();
    if (!challenge) return;
    if (code !== challenge.demoCode) { setError(c.downloadMismatch); return; }
    await act('operator_ekyc', null, null);
    setChallenge(null); setCode('');
  }
  return (
    <section className="panel">
      <span className="pill">{c.operatorEkycTitle}</span>
      <h2>{c.operatorEkycVerify}</h2>
      <dl className="review-metadata">
        <div><dt>{c.operatorEkycPending}</dt><dd className={verified ? 'verified' : ''}>{verified ? c.operatorEkycDone : c.operatorEkycPending}</dd></div>
        {verified && <div><dt>{c.operatorEkycVerifiedAt.replace('{date}', '')}</dt><dd>{fmtDate(profile.ekyc_verified_at)}</dd></div>}
      </dl>
      {verified ? (
        <p className="muted">{c.operatorEkycNote}</p>
      ) : (
        <>
          <p className="muted">{c.operatorEkycNote}</p>
          <button className="secondary" disabled={busy || pending} onClick={sendCode}>{c.sendDownloadCode}</button>
          {challenge && (
            <form className="stack" onSubmit={verify}>
              <label>{c.operatorEkycOtp}<input value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} autoComplete="off" inputMode="numeric" maxLength={6} required /></label>
              <p className="field-note">{c.cardDownloadDemoNote} <strong>{challenge.demoCode}</strong></p>
              <button className="primary" disabled={busy || pending || !/^\d{6}$/.test(code)}>{c.operatorEkycSubmit}</button>
            </form>
          )}
        </>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

export function OperatorEkycTab({ profile, refresh }) {
  return (
    <div>
      <OperatorEkyc profile={profile} refresh={refresh} />
      <SecurityAlerts />
    </div>
  );
}

export function RoleSwitch({ profile, refresh }) {
  const c = useCopy();
  const dialog = useRef(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const assigned = profile?.assigned_roles || [];
  const current = profile?.active_role || profile?.role;
  if (!assigned.length || assigned.length < 2) return null;
  async function proceed(event) {
    event.preventDefault();
    if (!selected || selected === current || busy) return;
    setBusy(true); setError('');
    try {
      const { error: e } = await supabase.rpc('st_act', { action: 'role_switch', target: null, value: selected });
      if (e) throw e;
      dialog.current?.close();
      refresh();
    } catch (e) { setError(e.message || c.roleSwitchLabel); }
    finally { setBusy(false); }
  }
  return (
    <div>
      <button type="button" className="secondary" onClick={() => { setSelected(''); setError(''); dialog.current?.showModal(); }}>{c.roleSwitchLabel}</button>
      <dialog ref={dialog} className="role-switch-dialog" aria-labelledby="role-switch-title" onCancel={e => { if (busy) e.preventDefault(); }}>
        <h2 id="role-switch-title">{c.roleSwitchLabel}</h2>
        <p className="muted">{c.roleSwitchLabel} · {current}</p>
        <p className="muted">{c.roleSwitchNote}</p>
        <form className="stack" onSubmit={proceed}>
          <label>{c.roleSwitchLabel}
            <select autoFocus value={selected} required disabled={busy} onChange={e => setSelected(e.target.value)}>
              <option value="">{c.roleSwitchLabel}</option>
              {assigned.map(r => <option key={r} value={r} disabled={r === current}>{r}{r === current ? ` (${c.roleSwitchLabel})` : ''}</option>)}
            </select>
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="actions">
            <button type="button" className="secondary" disabled={busy} onClick={() => dialog.current?.close()}>{c.detailCancel}</button>
            <button className="primary" disabled={busy || !selected}>{busy ? c.loading : c.roleSwitchLabel}</button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

export function ReviewWorklist({ role, onOpen, refresh }) {
  const c = useCopy();
  const [by, setBy] = useState('reference');
  const [query, setQuery] = useState('');
  const [scheme, setScheme] = useState('PMJAY');
  const [filters, setFilters] = useState({ by: 'reference', query: '', scheme: 'PMJAY' });
  const rows = useRows(async () => {
    let q = supabase.from('st_requests').select('*, st_beneficiaries(full_name,reference,district,state,scheme), st_members(full_name)').order('submitted_at', { ascending: false }).limit(100);
    if (role === 'isa') q = q.in('status', ['pending_isa']);
    if (role === 'sha') q = q.in('status', ['pending_sha', 'isa_recommended_rejection']);
    if (filters.scheme) q = q.eq('st_beneficiaries.scheme', filters.scheme);
    if (filters.query && filters.by === 'reference') q = q.ilike('id::text', `${filters.query}%`);
    const { data, error } = await q;
    if (error) return { data: null, error };
    let result = data || [];
    if (filters.query && filters.by === 'family') {
      const { data: bens } = await supabase.from('st_beneficiaries').select('id').ilike('reference', `${filters.query}%`);
      const ids = new Set((bens || []).map(b => b.id));
      result = result.filter(r => ids.has(r.beneficiary_id));
    }
    if (filters.query && filters.by === 'identity') {
      const { data: members } = await supabase.from('st_members').select('id').ilike('identity_ref', `${filters.query}%`);
      const ids = new Set((members || []).map(m => m.id));
      result = result.filter(r => ids.has(r.member_id) || (r.identity_ref || '').toLowerCase().startsWith(filters.query.toLowerCase()));
    }
    return { data: result, error: null };
  }, [role, filters]);
  const visible = rows.data;
  return (
    <section className="panel">
      <h2>{c.worklistTitle}</h2>
      <p className="muted">{c.worklistSearch}</p>
      <form className="filters" onSubmit={e => { e.preventDefault(); setFilters({ by, query: query.trim(), scheme }); }}>
        <label>{c.searchScheme}<select value={scheme} onChange={e => setScheme(e.target.value)}><option>PMJAY</option></select></label>
        <label>{c.searchBy}<select value={by} onChange={e => { setBy(e.target.value); setQuery(''); }}><option value="reference">Reference ID</option><option value="family">Family ID</option><option value="identity">Synthetic identity</option></select></label>
        <label>{c.searchValue}<input value={query} onChange={e => setQuery(e.target.value)} placeholder={by === 'family' ? 'ST-…' : by === 'identity' ? 'DEMO-ID-…' : 'Enter a request reference'} maxLength={80} /></label>
        <button className="primary"><Search size={16} /> {c.searchButton}</button>
      </form>
      <Feedback state={rows} />
      {visible?.length === 0 && <p className="muted">{c.worklistEmpty}</p>}
      {visible?.length > 0 && <p className="field-note">{c.worklistCount.replace('{n}', visible.length === 100 ? '100' : visible.length)}</p>}
      {visible?.map(r => (
        <button key={r.id} type="button" className="record review-row" onClick={() => onOpen(r.id)}>
          <span>
            <strong>{r.st_members?.full_name || r.st_beneficiaries?.full_name || '—'}</strong>
            <small>{requestKindLabel[r.kind]} · {r.st_beneficiaries?.reference} · {r.st_beneficiaries?.district}, {r.st_beneficiaries?.state}</small>
            <small>{r.id}</small>
          </span>
          <span className="pill">{requestStatusLabel[r.status] || r.status}{r.score !== null ? ` · ${r.score}% match` : ''}</span>
        </button>
      ))}
    </section>
  );
}

const caseEventLabels = {
  submitted: 'Request submitted',
  isa_decision: 'ISA decision recorded',
  decision: 'Review decision recorded',
};

export function CaseAudit({ requestId, revision = 0 }) {
  const c = useCopy();
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { setAudit(null); setError(''); }, [requestId, revision]);
  async function check() {
    setBusy(true); setError('');
    try {
      const { data, error: e } = await supabase.rpc('st_case_audit', { p_request: requestId });
      if (e) throw e;
      setAudit(data);
    } catch (e) { setError(e.message || c.reviewAuditVerify); }
    finally { setBusy(false); }
  }
  return (
    <section aria-label="Audit integrity">
      <h3>{c.reviewAudit}</h3>
      <button className="secondary" disabled={busy} onClick={check}>{c.reviewAuditVerify}</button>
      {audit && (
        <>
          <p role="status">{audit.integrity?.is_valid ? c.reviewAuditValid : c.reviewAuditStatus.replace('{status}', audit.integrity?.status || 'unknown')}</p>
          {audit.events?.length === 0 ? <p className="muted">{c.reviewAuditNone}</p> : (
            <ul className="review-history">
              {audit.events?.map((event, i) => (
                <li key={`${event.event}-${event.occurred_at}-${i}`}>
                  {String(event.event || '').replace(/^bis_/, '').replaceAll('_', ' ')} · {event.anchored ? c.reviewAuditAnchored : c.reviewAuditPending}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}

export function CaseReview({ requestId, role, back, refresh }) {
  const c = useCopy();
  const [compared, setCompared] = useState(false);
  const [checkedVerification, setCheckedVerification] = useState(false);
  const [decision, setDecision] = useState('');
  const [remarks, setRemarks] = useState('');
  const [notice, setNotice] = useState('');
  const [revision, setRevision] = useState(0);
  const data = useRows(() => supabase.from('st_requests').select('*, st_beneficiaries(*), st_members(*)').eq('id', requestId).single(), [requestId, revision]);
  const history = useRows(() => supabase.rpc('st_case_history', { p_request: requestId }), [requestId, revision]);
  const { act, pending, error } = useActions(refresh);
  const r = data.data;
  const events = history.data?.events || [];
  async function submit(event) {
    event.preventDefault();
    if (!r) return;
    const id = await act('review_decision', r.beneficiary_id, JSON.stringify({ request_id: r.id, decision, remarks: remarks.trim() }));
    if (id) { setNotice(c.reviewDecisionSaved); setDecision(''); setRemarks(''); setCompared(false); setCheckedVerification(false); setRevision(v => v + 1); }
  }
  const available = [];
  if (r) {
    if (role === 'isa' && r.status === 'pending_isa') available.push(['approve', c.reviewApprove], ['recommend_reject', c.reviewRecommendReject], ['reject', c.reviewReject]);
    if (role === 'sha' && ['pending_sha', 'isa_recommended_rejection'].includes(r.status)) available.push(['approve', c.reviewApprove], ['reject', c.reviewReject]);
  }
  return (
    <div>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> Back to worklist</button>
      <Feedback state={data} />
      {r && (
        <section className="panel">
          <div className="case-outcome">
            <div>
              <h2>{r.st_members?.full_name || r.st_beneficiaries?.full_name}</h2>
              <p className="field-note">{requestKindLabel[r.kind]}</p>
              <p className="muted">{r.st_beneficiaries?.reference} · {r.st_beneficiaries?.district}, {r.st_beneficiaries?.state}</p>
              <p className="case-reference">{r.id}</p>
            </div>
            {r.score !== null && <div className="score"><strong>{r.score}%</strong><span>Match score</span></div>}
          </div>
          <p><strong>{requestStatusLabel[r.status] || r.status}</strong></p>
          {r.auto_threshold && <p className="field-note">Automatic approval required a score above {r.auto_threshold}% at submission.</p>}
          {r.member_id && r.st_members && <><h3>Source and e-KYC comparison</h3><IdentityComparison source={r.st_members} verified={r.st_members} /></>}
          <dl className="review-metadata">
            <div><dt>Scheme</dt><dd>{r.st_beneficiaries?.scheme || 'PMJAY'}</dd></div>
            <div><dt>Verification</dt><dd>{r.method === 'OTP' ? 'Demo OTP' : r.method ? `${r.method.toLowerCase()} simulation` : '—'}</dd></div>
            {r.kind === 'family_addition' ? (
              <>
                <div><dt>Synthetic identity</dt><dd>{r.identity_ref || '—'}</dd></div>
                <div><dt>Date of birth</dt><dd>{r.birth_date || '—'}</dd></div>
                <div><dt>Relationship</dt><dd>{r.relationship || '—'}</dd></div>
                <div><dt>Supporting document</dt><dd>{r.document_type === 'BIRTH_RECORD' ? 'Demo birth record' : r.document_type === 'RELATIONSHIP_RECORD' ? 'Demo relationship record' : r.document_type || '—'}</dd></div>
                <div><dt>Demo document reference</dt><dd>{r.document_reference || '—'}</dd></div>
              </>
            ) : (
              <>
                <div><dt>Demo PIN</dt><dd>{r.pin_code || '—'}</dd></div>
                <div><dt>Consent and sample portrait</dt><dd>{r.consent && r.sample_portrait ? 'Recorded' : 'Review needed'}</dd></div>
              </>
            )}
            {r.remarks && <div><dt>Remarks</dt><dd>{r.remarks}</dd></div>}
          </dl>
          {r.document_digest && (
            <p><a className="help-link" href={`data:text/plain;charset=utf-8,${encodeURIComponent(`Sample supporting document\nReference: ${r.document_reference || '—'}\nType: ${r.document_type || '—'}\nDigest: ${r.document_digest}`)}`} download={`supporting-document-${r.id}.txt`}>{c.reviewSampleDoc}</a></p>
          )}
          {r.st_beneficiaries?.st_cards?.id && (
            <p className="field-note"><CheckCircle2 size={16} /> {c.reviewIssuedCard} · {(r.st_beneficiaries.st_cards.status || '').toLowerCase()} · <span className="case-reference">{r.st_beneficiaries.st_cards.id}</span></p>
          )}
          {available.length > 0 && (
            <form className="stack" onSubmit={submit}>
              <h3>{c.reviewSubmit}</h3>
              <label className="check-field"><input type="checkbox" checked={compared} disabled={pending} onChange={e => setCompared(e.target.checked)} /> {c.reviewCompare}</label>
              <label className="check-field"><input type="checkbox" checked={checkedVerification} disabled={pending} onChange={e => setCheckedVerification(e.target.checked)} /> {c.reviewCheck}</label>
              <label>{c.reviewSubmit}
                <select value={decision} disabled={pending} required onChange={e => setDecision(e.target.value)}>
                  <option value="">{c.reviewSubmit}</option>
                  {available.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                </select>
              </label>
              <label>{c.reviewRemarks}<textarea rows={3} maxLength={500} value={remarks} disabled={pending} required onChange={e => setRemarks(e.target.value)} /></label>
              <button className="primary" disabled={pending || !decision || !compared || !checkedVerification || !remarks.trim()}>{pending ? c.loading : c.reviewSubmit}</button>
            </form>
          )}
          <ActionsError error={error} />
          {notice && <p role="status" className="verified field-note">{notice}</p>}
          <section aria-label={c.reviewHistory}>
            <h3>{c.reviewHistory}</h3>
            <Feedback state={history} />
            {events.length === 0 && !history.loading && <p className="muted">No case history recorded yet.</p>}
            {events.length > 0 && (
              <ol className="review-history">
                {events.map((event, i) => (
                  <li key={`${event.type}-${event.occurred_at}-${i}`}>
                    <strong>{caseEventLabels[event.type] || event.type}</strong>
                    <span>{event.actor} · <time dateTime={event.occurred_at}>{fmtDate(event.occurred_at)}</time></span>
                    {event.remarks && <p>{event.remarks}</p>}
                  </li>
                ))}
              </ol>
            )}
          </section>
          <CaseAudit requestId={r.id} revision={revision} />
        </section>
      )}
    </div>
  );
}

export function CardStatusLookup({ role, onOpen }) {
  const c = useCopy();
  const [by, setBy] = useState('reference');
  const [query, setQuery] = useState('');
  const [scheme, setScheme] = useState('PMJAY');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function search(event) {
    event.preventDefault();
    setBusy(true); setError(''); setResult(null);
    try {
      let q = supabase.from('st_requests').select('*, st_beneficiaries(full_name,reference,district,state,scheme, st_cards(id,status,fulfillment_status)), st_members(full_name)').order('submitted_at', { ascending: false }).limit(20);
      if (scheme) q = q.eq('st_beneficiaries.scheme', scheme);
      if (by === 'reference') q = q.ilike('id::text', `${query.trim()}%`);
      const { data, error: e } = await q;
      if (e) throw e;
      let rows = data || [];
      if (by === 'family') {
        const { data: bens } = await supabase.from('st_beneficiaries').select('id').ilike('reference', `${query.trim()}%`);
        const ids = new Set((bens || []).map(b => b.id));
        rows = rows.filter(r => ids.has(r.beneficiary_id));
      }
      if (by === 'identity') {
        const { data: members } = await supabase.from('st_members').select('id').ilike('identity_ref', `${query.trim()}%`);
        const ids = new Set((members || []).map(m => m.id));
        rows = rows.filter(r => ids.has(r.member_id) || (r.identity_ref || '').toLowerCase().startsWith(query.trim().toLowerCase()));
      }
      const enriched = rows.map(r => {
        const cards = r.st_beneficiaries?.st_cards;
        const card = Array.isArray(cards) ? cards[0] || null : cards || null;
        return { ...r, card };
      });
      setResult(enriched);
    } catch (e) { setError(e.message || c.cardStatusTitle); }
    finally { setBusy(false); }
  }
  return (
    <section className="panel">
      <h2>{c.cardStatusTitle}</h2>
      <p className="muted">{c.cardStatusSearch}</p>
      <form className="filters" onSubmit={search}>
        <label>{c.cardStatusTitle}<select value={scheme} onChange={e => setScheme(e.target.value)}><option>PMJAY</option></select></label>
        <label>{c.cardStatusSearch}<select value={by} onChange={e => { setBy(e.target.value); setQuery(''); }}><option value="reference">Reference ID</option><option value="family">Family ID</option><option value="identity">Synthetic identity</option></select></label>
        <label>{c.cardStatusSearch}<input value={query} onChange={e => setQuery(e.target.value)} placeholder={by === 'family' ? 'ST-…' : by === 'identity' ? 'DEMO-ID-…' : 'Enter a request reference'} maxLength={80} required /></label>
        <button className="primary" disabled={busy}><Search size={16} /> {c.cardStatusSearch}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {result?.length === 0 && <p className="muted">{c.cardStatusEmpty}</p>}
      {result?.map(r => (
        <button key={r.id} type="button" className="record review-row" onClick={() => onOpen?.(r.id)}>
          <span>
            <strong>{r.st_members?.full_name || r.st_beneficiaries?.full_name}</strong>
            <small>{requestKindLabel[r.kind]} · {r.st_beneficiaries?.reference}</small>
            <small>{r.id}</small>
          </span>
          <span className="pill">{requestStatusLabel[r.status] || r.status}{r.card ? ` · ${c.cardStatusCard} ${r.card.status === 'deactivated' ? c.cardInactive : fulfillmentLabel[r.card.fulfillment_status] || r.card.fulfillment_status}` : ` · ${c.cardStatusNoCard}`}</span>
        </button>
      ))}
    </section>
  );
}

export function CardActions({ refresh }) {
  const c = useCopy();
  const confirmation = useRef(null);
  const [by, setBy] = useState('family');
  const [query, setQuery] = useState('');
  const [scheme, setScheme] = useState('PMJAY');
  const [cards, setCards] = useState(null);
  const [selected, setSelected] = useState([]);
  const [reason, setReason] = useState('');
  const [remarks, setRemarks] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { act, pending } = useActions(refresh);
  async function search(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice(''); setSelected([]); setCards(null);
    try {
      let benIds = null;
      if (by === 'family') {
        const { data } = await supabase.from('st_beneficiaries').select('id').ilike('reference', `${query.trim()}%`);
        benIds = (data || []).map(b => b.id);
      }
      if (by === 'identity') {
        const { data: members } = await supabase.from('st_members').select('beneficiary_id').ilike('identity_ref', `${query.trim()}%`);
        benIds = [...new Set((members || []).map(m => m.beneficiary_id))];
      }
      let q = supabase.from('st_cards').select('*, st_beneficiaries(full_name,reference,district,state,scheme)').order('issued_at', { ascending: false }).limit(100);
      if (scheme) q = q.eq('st_beneficiaries.scheme', scheme);
      if (benIds) q = q.in('beneficiary_id', benIds.length ? benIds : ['00000000-0000-0000-0000-000000000000']);
      if (by === 'card') q = q.ilike('id::text', `${query.trim()}%`);
      const { data, error: e } = await q;
      if (e) throw e;
      setCards(data || []);
    } catch (e) { setError(e.message || c.cardActionsSearch); }
    finally { setBusy(false); }
  }
  async function deactivate() {
    if (!reason || !selected.length || !remarks.trim()) return;
    setError(''); setNotice('');
    let done = 0;
    for (const card of cards.filter(c => selected.includes(c.id))) {
      const id = await act('card_deactivate', card.beneficiary_id, JSON.stringify({ card_id: card.id, reason, remarks: remarks.trim() }));
      if (id) done++;
    }
    confirmation.current?.close();
    if (done) {
      setNotice(c.cardActionsDone);
      setSelected([]); setReason(''); setRemarks('');
      setCards(prev => prev?.map(c => selected.includes(c.id) ? { ...c, status: 'deactivated', deactivation_reason: reason, deactivation_remarks: remarks.trim(), deactivated_at: new Date().toISOString() } : c));
    }
  }
  const available = cards?.filter(c => c.status === 'active') || [];
  const canSelect = available.slice(0, 50);
  return (
    <section className="panel">
      <h2>{c.cardActionsTitle}</h2>
      <p className="muted">{c.cardActionsTitle}</p>
      <form className="filters" onSubmit={search}>
        <label>{c.searchScheme}<select value={scheme} onChange={e => setScheme(e.target.value)}><option>PMJAY</option></select></label>
        <label>{c.searchBy}<select value={by} onChange={e => { setBy(e.target.value); setQuery(''); }}><option value="family">Family ID</option><option value="identity">Synthetic identity</option><option value="card">Demo card ID</option></select></label>
        <label>{c.searchValue}<input value={query} onChange={e => setQuery(e.target.value)} placeholder={by === 'family' ? 'ST-…' : by === 'identity' ? 'DEMO-ID-…' : 'Enter a demo card reference'} maxLength={80} required /></label>
        <button className="primary" disabled={busy}><Search size={16} /> {c.cardActionsSearch}</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status" className="field-note">{notice}</p>}
      {cards?.length === 0 && <p className="muted">{c.cardActionsEmpty}</p>}
      {available.length > 0 && (
        <label className="card-action-selection">
          <input type="checkbox" disabled={pending} checked={selected.length === canSelect.length && canSelect.length > 0}
            onChange={e => setSelected(e.target.checked ? canSelect.map(c => c.id) : [])} />
          {c.cardActionsSelect}{available.length > 50 ? ' (50)' : ''}
        </label>
      )}
      {cards?.map(card => (
        <div className="record" key={card.id}>
          {card.status === 'active' && <input type="checkbox" aria-label={`Select card for ${card.st_beneficiaries?.full_name}`} checked={selected.includes(card.id)} disabled={pending || (selected.length >= 50 && !selected.includes(card.id))} onChange={e => setSelected(cur => e.target.checked ? [...cur, card.id] : cur.filter(x => x !== card.id))} />}
          <div>
            <strong>{card.st_beneficiaries?.full_name}</strong>
            <small>{card.st_beneficiaries?.reference} · {card.st_beneficiaries?.district}, {card.st_beneficiaries?.state}</small>
            <small>{card.id}</small>
            {card.deactivation_reason && (
              <div className="card-action-history">
                <strong>{deactivationReasons[card.deactivation_reason] || card.deactivation_reason}</strong>
                <p>{card.deactivation_remarks}</p>
                <p className="field-note">{card.deactivated_at ? fmtDate(card.deactivated_at) : ''}</p>
              </div>
            )}
          </div>
          <span className="pill">{card.status === 'active' ? c.cardActive : c.cardInactive}</span>
        </div>
      ))}
      {selected.length > 0 && (
        <form className="stack" onSubmit={e => { e.preventDefault(); confirmation.current?.showModal(); }}>
          <label>{c.cardActionsReason}
            <select value={reason} disabled={pending} required onChange={e => setReason(e.target.value)}>
              <option value="">{c.cardActionsReason}</option>
              {Object.entries(deactivationReasons).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
          <label>{c.cardActionsRemarks}<textarea rows={3} maxLength={500} value={remarks} disabled={pending} required onChange={e => setRemarks(e.target.value)} /></label>
          <button className="primary" disabled={pending || !reason || !remarks.trim()}><ShieldAlert size={16} /> {c.cardActionsDeactivate}</button>
        </form>
      )}
      <dialog ref={confirmation} className="deactivation-dialog" aria-labelledby="deactivation-title" aria-describedby="deactivation-impact" onCancel={e => { if (pending) e.preventDefault(); }}>
        <ShieldAlert size={22} aria-hidden="true" />
        <h2 id="deactivation-title">{c.cardActionsTitle2.replace('{n}', selected.length).replace('{cards}', c.cardStatusCard)}</h2>
        <p id="deactivation-impact" className="muted">{c.cardActionsImpact}</p>
        {reason && <p className="field-note">{deactivationReasons[reason]}</p>}
        <ul>{cards?.filter(c => selected.includes(c.id)).map(c => <li key={c.id}>{c.st_beneficiaries?.full_name}</li>)}</ul>
        <div className="actions">
          <button className="secondary" type="button" disabled={pending} autoFocus onClick={() => confirmation.current?.close()}>{c.cardActionsCancel}</button>
          <button className="primary" type="button" disabled={pending} onClick={() => void deactivate()}>{pending ? c.cardActionsDeactivating : c.cardActionsDeactivate}</button>
        </div>
      </dialog>
    </section>
  );
}

export function AgencyWorkspace({ refresh, onDeliver }) {
  const c = useCopy();
  const [stage, setStage] = useState('ready');
  const [selected, setSelected] = useState([]);
  const [district, setDistrict] = useState('');
  const [familyRef, setFamilyRef] = useState('');
  const [filters, setFilters] = useState({ district: '', familyRef: '' });
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const { act, pending } = useActions(refresh);
  const data = useRows(async () => {
    let q = supabase.from('st_cards').select('*, st_beneficiaries(full_name,reference,district,state)').eq('status', 'active').order('issued_at', { ascending: false }).limit(200);
    if (filters.district) q = q.ilike('st_beneficiaries.district', `%${filters.district}%`);
    const { data: cards, error: e } = await q;
    if (e) return { data: null, error: e };
    let rows = cards || [];
    if (filters.familyRef) {
      const { data: bens } = await supabase.from('st_beneficiaries').select('id').ilike('reference', `${filters.familyRef}%`);
      const ids = new Set((bens || []).map(b => b.id));
      rows = rows.filter(c => ids.has(c.beneficiary_id));
    }
    return { data: rows, error: null };
  }, [filters, revision]);
  const rows = (data.data || []).filter(c => c.fulfillment_status === stage);
  const selectable = stage === 'ready' || stage === 'printed';
  const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kolkata', dateStyle: 'short' }).format(new Date());
  const batches = [...new Set((data.data || []).map(c => c.print_batch).filter(Boolean))].map(ref => {
    const inBatch = (data.data || []).filter(c => c.print_batch === ref);
    return { reference: ref, district: inBatch[0]?.st_beneficiaries?.district || '—', cardCount: inBatch.length, activeCardCount: inBatch.filter(c => c.status === 'active').length, printedOn: inBatch[0]?.printed_on || null };
  });
  function exportCsv(batch) {
    const inBatch = (data.data || []).filter(c => c.print_batch === batch.reference && c.status === 'active');
    const lines = ['card_id,member_name,family_reference,district,state', ...inBatch.map(c => [c.id, `"${(c.st_beneficiaries?.full_name || '').replace(/"/g, '""')}"`, c.st_beneficiaries?.reference || '', c.st_beneficiaries?.district || '', c.st_beneficiaries?.state || ''].join(','))];
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/csv' }));
    const a = document.createElement('a'); a.href = url; a.download = `${batch.reference}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function run(action, card, value, message) {
    setError(''); setNotice('');
    const id = await act(action, card.beneficiary_id, JSON.stringify(value));
    if (id) setNotice(message);
  }
  return (
    <div>
      <section className="panel">
        <h2>{c.agencyTitle}</h2>
        <p className="muted">{c.agencyTitle}</p>
        <form className="filters" onSubmit={e => { e.preventDefault(); setFilters({ district: district.trim(), familyRef: familyRef.trim() }); setSelected([]); }}>
          <label>District<input value={district} onChange={e => setDistrict(e.target.value)} placeholder="Pune" maxLength={48} /></label>
          <label>Family reference<input value={familyRef} onChange={e => setFamilyRef(e.target.value)} placeholder="ST-…" maxLength={32} /></label>
          <button className="primary" disabled={pending}><Search size={16} /> Search cards</button>
        </form>
        <div className="agency-view" aria-label="Card fulfillment statuses">
          {Object.entries(fulfillmentLabel).map(([v, l]) => (
            <button key={v} type="button" aria-pressed={stage === v} disabled={pending} onClick={() => { setStage(v); setSelected([]); }}>{l}</button>
          ))}
        </div>
        <Feedback state={data} />
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
        {!data.loading && rows.length === 0 && <p className="muted">No cards at this stage.</p>}
        {rows.map(card => (
          <div className="record" key={card.id}>
            {selectable && <input type="checkbox" aria-label={`Select ${card.st_beneficiaries?.full_name}`} checked={selected.includes(card.id)} disabled={pending || (selected.length >= 50 && !selected.includes(card.id))} onChange={e => setSelected(cur => e.target.checked ? [...cur, card.id] : cur.filter(x => x !== card.id))} />}
            <div>
              <strong>{card.st_beneficiaries?.full_name}</strong>
              <small>{card.st_beneficiaries?.reference} · {card.st_beneficiaries?.district}</small>
              {card.agent_name && <small>Agent {card.agent_name} · {card.agent_contact}</small>}
              {card.handed_over_on && <small>Handover {card.handed_over_on} · {card.handover_batch}</small>}
            </div>
            <span className="pill">{fulfillmentLabel[card.fulfillment_status]}</span>
            {onDeliver && <button className="secondary" disabled={pending} onClick={() => onDeliver(card.beneficiary_id)}>{stage === 'handed_over' ? c.agencyDeliver : c.agencyViewCard}</button>}
          </div>
        ))}
        {stage === 'ready' && rows.length > 0 && (
          <div className="actions">
            <button className="secondary" disabled={pending || !selected.length} onClick={async () => {
              const ref = `PB-${Date.now().toString(36).toUpperCase()}`;
              let done = 0;
              for (const card of rows.filter(c => selected.includes(c.id))) {
                const id = await act('card_print_batch', card.beneficiary_id, { batch_ref: ref });
                if (id) done++;
              }
              if (done) { setNotice(c.agencyBatchCreated.replace('{ref}', ref)); setSelected([]); setRevision(v => v + 1); }
            }}>{c.agencyCreateBatch}</button>
          </div>
        )}
        {stage === 'printed' && rows.length > 0 && (
          <form className="stack" onSubmit={async e => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const ref = `HB-${Date.now().toString(36).toUpperCase()}`;
            let done = 0;
            for (const card of rows.filter(c => selected.includes(c.id))) {
              const id = await act('card_handover', card.beneficiary_id, { batch_ref: ref, agent_name: f.get('agentName'), agent_contact: f.get('agentContact'), handed_over_on: f.get('handedOverOn') });
              if (id) done++;
            }
            if (done) { setNotice(c.agencyHandoverRecorded.replace('{ref}', ref)); setSelected([]); setRevision(v => v + 1); }
          }}>
            <label>Delivery agent name<input name="agentName" required maxLength={80} placeholder="e.g. Ramesh Kumar" /></label>
            <label>Agent contact<input name="agentContact" required maxLength={40} placeholder="e.g. +91 98XXX XXXXX" /></label>
            <label>Handover date<input type="date" name="handedOverOn" max={today} defaultValue={today} required /></label>
            <button className="primary" disabled={pending || !selected.length}>Confirm handover</button>
          </form>
        )}
      </section>
      <section className="panel">
        <h2>Print batches</h2>
        {batches.length === 0 && <p className="muted">Create a batch from cards ready for printing.</p>}
        {batches.map(batch => (
          <div className="record" key={batch.reference}>
            <div>
              <strong>{batch.district} · {batch.cardCount} {batch.cardCount === 1 ? 'card' : 'cards'}</strong>
              <small>{batch.reference}</small>
              {batch.activeCardCount !== batch.cardCount && <small>{batch.activeCardCount} of {batch.cardCount} cards active</small>}
              {batch.printedOn ? <small>Printed {batch.printedOn}</small> : <small>Not printed yet</small>}
            </div>
            <div className="actions">
              {batch.activeCardCount > 0 && <button className="secondary" onClick={() => exportCsv(batch)}><Download size={15} /> {c.agencyExport}</button>}
              {!batch.printedOn && (
                <form onSubmit={async e => {
                  e.preventDefault();
                  const printedOn = new FormData(e.currentTarget).get('printedOn');
                  let done = 0;
                  for (const card of (data.data || []).filter(c => c.print_batch === batch.reference)) {
                    const id = await act('card_printed', card.beneficiary_id, { printed_on: printedOn });
                    if (id) done++;
                  }
                  if (done) { setNotice(c.agencyPrintRecorded); setRevision(v => v + 1); }
                }}>
                  <label>Print date<input type="date" name="printedOn" defaultValue={today} max={today} required /></label>
                  <button className="secondary" disabled={pending}>{c.agencyMarkPrinted}</button>
                </form>
              )}
            </div>
          </div>
        ))}
      </section>
    </div>
  );
}

const fulfillmentEventLabels = { PRINT_QUEUED: 'Queued for printing', PRINTED: 'Printed', HANDED_OVER: 'Handed to delivery agent', DELIVERED: 'Receipt confirmed', DEACTIVATED: 'Card deactivated' };

export function CardDelivery({ beneficiary, card, role, back, refresh }) {
  const c = useCopy();
  const [method, setMethod] = useState('OTP');
  const [proof, setProof] = useState(null);
  const [receiverCode, setReceiverCode] = useState('');
  const [staffCode, setStaffCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { act, pending } = useActions(refresh);
  const history = useRows(() => supabase.rpc('st_card_history', { p_card: card.id }), [card.id, card.fulfillment_status, card.delivered_at]);
  function clearProof() { setProof(null); setReceiverCode(''); setStaffCode(''); setConfirmSample(false); setError(''); }
  function start() {
    clearProof(); setBusy(true);
    const demoCode = method === 'OTP' ? String(Math.floor(100000 + Math.random() * 900000)) : null;
    const staff = String(Math.floor(100000 + Math.random() * 900000));
    setProof({ demoCode, staffCode: staff });
    setBusy(false);
  }
  async function complete(event) {
    event.preventDefault();
    if (!proof) return;
    const receiverOk = method === 'OTP' ? receiverCode === proof.demoCode : confirmSample;
    if (!receiverOk || staffCode !== proof.staffCode) { setError(c.deliveryMismatch); return; }
    setBusy(true); setError('');
    const id = await act('card_delivered', beneficiary.id, JSON.stringify({ card_id: card.id }));
    setBusy(false);
    if (id) { clearProof(); setNotice(c.deliveryDone); }
  }
  const ready = /^\d{6}$/.test(staffCode) && (method === 'OTP' ? /^\d{6}$/.test(receiverCode) : confirmSample);
  const canDeliver = card.status === 'active' && (role === 'agency' ? card.fulfillment_status === 'handed_over' : card.fulfillment_status === 'ready');
  const historyEvents = history.data?.events || [];
  return (
    <div>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> {c.deliveryBack}</button>
      <section className="panel">
        <h2>{c.deliveryTitle}</h2>
        <p className="muted">{c.deliveryNote}</p>
        <div className="case-outcome">
          <div><h3>{beneficiary.full_name}</h3><p>{beneficiary.reference} · {beneficiary.district}</p><p className="case-reference">{card.id}</p></div>
          <strong>{card.status === 'deactivated' ? c.cardInactive : fulfillmentLabel[card.fulfillment_status]}</strong>
        </div>
        <dl className="review-metadata">
          <div><dt>{c.deliveryReceiver}</dt><dd>{beneficiary.reference}</dd></div>
          {card.agent_name && <div><dt>{c.deliveryReceiver}</dt><dd>{card.agent_name} · {card.agent_contact}</dd></div>}
          {card.delivered_at && <div><dt>{c.deliveryDone}</dt><dd>{fmtDate(card.delivered_at)}</dd></div>}
        </dl>
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="verified field-note">{notice}</p>}
        {canDeliver ? (
          <>
            <h3>{c.deliveryConfirm}</h3>
            <div className="stack">
              <label>{c.deliveryReceiver}
                <select value={method} disabled={busy || pending} onChange={e => { setMethod(e.target.value); clearProof(); }}>
                  <option value="OTP">{c.operatorEkycOtp}</option>
                  <option value="FINGERPRINT">{c.operatorEkycFingerprint}</option>
                  <option value="IRIS">{c.operatorEkycIris}</option>
                </select>
              </label>
              <div className="actions"><button className="secondary" disabled={busy || pending} onClick={start}>{c.deliveryConfirm}</button></div>
              {proof && (
                <form className="stack" onSubmit={complete}>
                  {proof.demoCode ? (
                    <>
                      <label>{c.operatorEkycOtp}<input value={receiverCode} onChange={e => setReceiverCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
                      <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.demoCode}</strong></p>
                    </>
                  ) : (
                    <label className="check-field"><input type="checkbox" checked={confirmSample} onChange={e => setConfirmSample(e.target.checked)} /> {c.ekycConfirm}</label>
                  )}
                  <label>{c.deliveryStaff}<input value={staffCode} onChange={e => setStaffCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
                  <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.staffCode}</strong></p>
                  <button className="primary" disabled={busy || pending || !ready}><ShieldCheck size={16} /> {c.deliveryConfirm}</button>
                </form>
              )}
            </div>
          </>
        ) : card.fulfillment_status !== 'delivered' && card.status !== 'deactivated' && (
          <p className="field-note">{role === 'agency' ? c.deliveryAgencyNote : c.deliveryOperatorNote}</p>
        )}
        {historyEvents.length > 0 && (
          <section aria-label={c.deliveryHistory}>
            <h3>{c.deliveryHistory}</h3>
            <ol className="review-history">
              {historyEvents.map((event, i) => (
                <li key={`${event.type}-${event.occurred_at}-${i}`}>
                  <strong>{fulfillmentEventLabels[event.type] || event.type}</strong>
                  <span>{event.actor} · <time dateTime={event.occurred_at}>{fmtDate(event.occurred_at)}</time></span>
                </li>
              ))}
            </ol>
          </section>
        )}
      </section>
    </div>
  );
}

export function FamilyAddition({ beneficiary, role, back, refresh }) {
  const c = useCopy();
  const [identityRef, setIdentityRef] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [relationship, setRelationship] = useState('CHILD');
  const [documentType, setDocumentType] = useState('BIRTH_RECORD');
  const [documentReference, setDocumentReference] = useState('DEMO-DOC-001');
  const [file, setFile] = useState(null);
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState('');
  const [method, setMethod] = useState('OTP');
  const [proof, setProof] = useState(null);
  const [identityCode, setIdentityCode] = useState('');
  const [operatorCode, setOperatorCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [verified, setVerified] = useState(false);
  const [verifyError, setVerifyError] = useState('');
  const [revision, setRevision] = useState(0);
  const submitted = useRows(() => supabase.from('st_requests').select('*').eq('beneficiary_id', beneficiary.id).eq('kind', 'family_addition').order('submitted_at', { ascending: false }).limit(10), [beneficiary.id, revision]);
  const { act, pending, error } = useActions(refresh);
  function clearVerification() {
    setProof(null); setVerified(false); setIdentityCode(''); setOperatorCode(''); setConfirmSample(false); setVerifyError(''); setConsent(false); setFile(null);
  }
  function startVerification() {
    clearVerification();
    setProof({
      demoCode: method === 'OTP' ? String(Math.floor(100000 + Math.random() * 900000)) : null,
      operatorCode: String(Math.floor(100000 + Math.random() * 900000)),
    });
  }
  function verifyBoth(event) {
    event.preventDefault();
    if (!proof) return;
    const identityOk = method === 'OTP' ? identityCode === proof.demoCode : confirmSample;
    if (!identityOk || operatorCode !== proof.operatorCode) { setVerifyError(c.downloadMismatch); return; }
    setVerified(true); setIdentityCode(''); setOperatorCode('');
  }
  const proofReady = /^\d{6}$/.test(operatorCode) && (method === 'OTP' ? /^\d{6}$/.test(identityCode) : confirmSample);
  async function submit(event) {
    event.preventDefault();
    setNotice('');
    let digest = '';
    if (file) {
      const buf = await file.arrayBuffer();
      const hash = await crypto.subtle.digest('SHA-256', buf);
      digest = [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('');
    }
    const id = await act('member_add_request', beneficiary.id, JSON.stringify({ identity_ref: identityRef, birth_date: birthDate, relationship, document_type: documentType, document_reference: documentReference, document_digest: digest || null }));
    if (id) { setNotice(c.familySubmitted); setIdentityRef(''); setBirthDate(''); clearVerification(); setRevision(v => v + 1); }
  }
  return (
    <div>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> Back to family record</button>
      <section className="panel">
        <h2>{c.familyTitle}</h2>
        <p className="muted">{c.familyTitle}</p>
        <div className="stack">
          <h3>{c.familyVerifyIdentity}</h3>
          <label>{c.familyIdentityRef}<input value={identityRef} onChange={e => { setIdentityRef(e.target.value); clearVerification(); }} placeholder="DEMO-ID-003" maxLength={40} required /></label>
          <label>{c.operatorEkycMethod}
            <select value={method} disabled={pending} onChange={e => { setMethod(e.target.value); clearVerification(); }}>
              <option value="OTP">{c.operatorEkycIdentity}</option><option value="FINGERPRINT">{c.operatorEkycFingerprint}</option><option value="IRIS">{c.operatorEkycIris}</option>
            </select>
          </label>
          <div className="actions"><button className="secondary" disabled={pending || !identityRef.trim()} onClick={startVerification}>{c.familyVerifyIdentity}</button></div>
          {proof && !verified && (
            <form className="stack" onSubmit={verifyBoth}>
              {proof.demoCode ? (
                <>
                  <label>{c.operatorEkycIdentity}<input value={identityCode} onChange={e => setIdentityCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
                  <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.demoCode}</strong></p>
                </>
              ) : (
                <label className="check-field"><input type="checkbox" checked={confirmSample} onChange={e => setConfirmSample(e.target.checked)} /> {c.familyVerifyIdentity}</label>
              )}
              <label>{c.operatorEkycOtp}<input value={operatorCode} onChange={e => setOperatorCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
              <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.operatorCode}</strong></p>
              <button className="primary" disabled={pending || !proofReady}>{c.familyVerifyOperator}</button>
            </form>
          )}
          {verifyError && <p className="error" role="alert">{verifyError}</p>}
          {verified && <p className="verified field-note" role="status">{c.familyIdentityVerified} {c.familyOperatorVerified}</p>}
        </div>
        {verified && (
          <form className="stack" onSubmit={submit}>
            <h3>Review the verified sample</h3>
            <label>{c.familyBirthDate}<input type="date" value={birthDate} onChange={e => setBirthDate(e.target.value)} required /></label>
            <label>Relationship to the family
              <select value={relationship} onChange={e => setRelationship(e.target.value)}>
                <option value="CHILD">Child</option><option value="SIBLING">Sibling</option><option value="PARENT">Parent</option><option value="SPOUSE">Spouse</option><option value="OTHER">Other</option>
              </select>
            </label>
            <label>Document type
              <select value={documentType} onChange={e => setDocumentType(e.target.value)}>
                <option value="BIRTH_RECORD">Demo birth record</option><option value="RELATIONSHIP_RECORD">Demo relationship record</option>
              </select>
            </label>
            <label>Demo document reference<input value={documentReference} onChange={e => setDocumentReference(e.target.value)} pattern="DEMO-DOC-[A-Z0-9]{1,16}" maxLength={25} required /></label>
            <p><a className="help-link" href={`data:text/plain;charset=utf-8,${encodeURIComponent('Sample supporting document\nThis is a synthetic fixture for demonstration only.')}`} download="sample-supporting-document.txt">{c.familySampleDoc}</a></p>
            <label>{c.familyDocument}<input type="file" accept=".txt,text/plain" onChange={e => setFile(e.target.files?.[0] ?? null)} required /></label>
            <p className="field-note">{c.familyDocumentHint}</p>
            <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I consent to submitting this synthetic request.</label>
            <button className="primary" disabled={pending || !consent || !file}>Submit for ISA review</button>
          </form>
        )}
        <ActionsError error={error} />
        {notice && <p role="status" className="verified field-note">{notice}</p>}
        <section aria-label={c.familySubmittedList}>
          <h3>{c.familySubmittedList}</h3>
          <Feedback state={submitted} />
          {submitted.data?.length === 0 && !submitted.loading && <p className="muted">{c.familyNone}</p>}
          {submitted.data?.map(r => (
            <div className="record" key={r.id}>
              <div>
                <strong>{r.identity_ref || c.familyTitle}</strong>
                <small>{r.id} · {fmtDate(r.submitted_at)}</small>
                {r.document_reference && <small>{c.familyDoc.replace('{ref}', r.document_reference)}</small>}
              </div>
              <span className="pill">{requestStatusLabel[r.status] || r.status}</span>
            </div>
          ))}
        </section>
      </section>
    </div>
  );
}

export function IdentityLink({ beneficiary, member, back, refresh }) {
  const c = useCopy();
  const [identityRef, setIdentityRef] = useState(member.identity_ref || '');
  const [method, setMethod] = useState('OTP');
  const [proof, setProof] = useState(null);
  const [identityCode, setIdentityCode] = useState('');
  const [operatorCode, setOperatorCode] = useState('');
  const [confirmSample, setConfirmSample] = useState(false);
  const [verified, setVerified] = useState(false);
  const [consent, setConsent] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const submitted = useRows(() => supabase.from('st_requests').select('*').eq('member_id', member.id).eq('kind', 'identity_link').order('submitted_at', { ascending: false }).limit(10), [member.id, revision]);
  const { act, pending } = useActions(refresh);
  function start() {
    setError(''); setVerified(false); setIdentityCode(''); setOperatorCode(''); setConfirmSample(false);
    setProof({
      demoCode: method === 'OTP' ? String(Math.floor(100000 + Math.random() * 900000)) : null,
      operatorCode: String(Math.floor(100000 + Math.random() * 900000)),
    });
  }
  function verify(event) {
    event.preventDefault();
    if (!proof) return;
    const identityOk = method === 'OTP' ? identityCode === proof.demoCode : confirmSample;
    if (!identityOk || operatorCode !== proof.operatorCode) { setError(c.downloadMismatch); return; }
    setVerified(true); setIdentityCode(''); setOperatorCode('');
  }
  async function submit(event) {
    event.preventDefault();
    setNotice(''); setError('');
    const score = computeScore(member, { ...member, identity_ref: identityRef });
    const id = await act('identity_link', beneficiary.id, JSON.stringify({ member_id: member.id, identity_ref: identityRef, score }));
    if (id) { setNotice(c.identitySubmitted); setRevision(v => v + 1); }
  }
  const proofReady = /^\d{6}$/.test(operatorCode) && (method === 'OTP' ? /^\d{6}$/.test(identityCode) : confirmSample);
  return (
    <div>
      <button className="text-button" onClick={back}><ArrowLeft size={16} /> Back to family record</button>
      <section className="panel">
        <h2>{c.identityTitle}</h2>
        <p className="muted">{beneficiary.reference} · {member.full_name}</p>
        {member.identity_ref && <p className="verified">{c.identityRef} {member.identity_ref}</p>}
        <div className="stack">
          <label>{c.identityRef}<input value={identityRef} onChange={e => { setIdentityRef(e.target.value); setProof(null); setVerified(false); }} placeholder="DEMO-ID-001" maxLength={40} required /></label>
          <label>{c.operatorEkycMethod}
            <select value={method} disabled={pending} onChange={e => { setMethod(e.target.value); setProof(null); setVerified(false); }}>
              <option value="OTP">{c.operatorEkycIdentity}</option><option value="FINGERPRINT">{c.operatorEkycFingerprint}</option><option value="IRIS">{c.operatorEkycIris}</option>
            </select>
          </label>
          <div className="actions"><button className="secondary" disabled={pending || !identityRef.trim()} onClick={start}>{c.familyVerifyIdentity}</button></div>
          {proof && !verified && (
            <form className="stack" onSubmit={verify}>
              {proof.demoCode ? (
                <>
                  <label>{c.operatorEkycIdentity}<input value={identityCode} onChange={e => setIdentityCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
                  <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.demoCode}</strong></p>
                </>
              ) : (
                <label className="check-field"><input type="checkbox" checked={confirmSample} onChange={e => setConfirmSample(e.target.checked)} /> {c.familyVerifyIdentity}</label>
              )}
              <label>{c.operatorEkycOtp}<input value={operatorCode} onChange={e => setOperatorCode(e.target.value.replace(/\D/g, ''))} inputMode="numeric" autoComplete="off" maxLength={6} required /></label>
              <p className="field-note">{c.cardDownloadDemoNote} <strong>{proof.operatorCode}</strong></p>
              <button className="primary" disabled={pending || !proofReady}>{c.familyVerifyOperator}</button>
            </form>
          )}
        </div>
        {verified && (
          <form className="stack" onSubmit={submit}>
            <h3>Review the verified sample</h3>
            <dl className="review-metadata">
              <div><dt>{c.fieldName}</dt><dd>{member.full_name}</dd></div>
              <div><dt>{c.fieldGender}</dt><dd>{member.gender || '—'}</dd></div>
              <div><dt>{c.fieldBirthYear}</dt><dd>{member.birth_year || '—'}</dd></div>
            </dl>
            <label className="check-field"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I consent to submitting this synthetic request.</label>
            <button className="primary" disabled={pending || !consent}>Submit for ISA review</button>
          </form>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="verified field-note">{notice}</p>}
        <section aria-label={c.familySubmittedList}>
          <h3>{c.familySubmittedList}</h3>
          <Feedback state={submitted} />
          {submitted.data?.length === 0 && !submitted.loading && <p className="muted">{c.identityNone}</p>}
          {submitted.data?.map(r => (
            <div className="record" key={r.id}>
              <div>
                <strong>{r.identity_ref || c.identityTitle}</strong>
                <small>{r.id} · {fmtDate(r.submitted_at)}</small>
              </div>
              <span className="pill">{requestStatusLabel[r.status] || r.status}</span>
            </div>
          ))}
        </section>
      </section>
    </div>
  );
}

export function SecurityAlerts() {
  const c = useCopy();
  const securitySignalNames = {
    SIGN_IN_REJECTED: c.alertsSignInRejected,
    CARD_QR_REJECTED: c.alertsQrRejected,
    CARD_VOLUME: c.alertsCardVolume,
  };
  const [signals, setSignals] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    supabase.rpc('st_security_alerts').then(({ data, error: e }) => {
      if (!active) return;
      if (e) setError(e.message);
      else setSignals(data || []);
    });
    return () => { active = false; };
  }, [revision]);
  return (
    <section className="panel" aria-label={c.alertsTitle}>
      <h2>{c.alertsTitle}</h2>
      <p className="muted">{c.alertsTitle}</p>
      <div className="actions"><button className="secondary" onClick={() => setRevision(v => v + 1)}>{c.alertsRefresh}</button></div>
      {error ? <p role="alert" className="error">{error}</p> : signals === null ? <p role="status">{c.loading}</p>
        : signals.length === 0 ? <p role="status">{c.alertsEmpty}</p>
        : <ul className="review-history">{signals.map(signal => (
          <li key={signal.kind}>{securitySignalNames[signal.kind] || signal.kind} · {signal.count} events</li>
        ))}</ul>}
    </section>
  );
}

export function HospitalSearch({ compact = false }) {
  const c = useCopy();
  const [stateFilter, setStateFilter] = useState('');
  const [district, setDistrict] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [filters, setFilters] = useState({ state: '', district: '', specialty: '' });
  const rows = useRows(() => {
    let q = supabase.from('st_hospitals').select('*').eq('empanelled', true).order('name');
    if (filters.state) q = q.eq('state', filters.state);
    if (filters.district) q = q.ilike('district', `%${filters.district}%`);
    if (filters.specialty) q = q.ilike('specialties', `%${filters.specialty}%`);
    return q;
  }, [filters]);
  return (
    <section className="panel">
      <h2>{c.hospitalsTitle}</h2>
      <p className="muted">{c.hospitalsTitle}</p>
      <form className="filters" onSubmit={e => { e.preventDefault(); setFilters({ state: stateFilter, district: district.trim(), specialty: specialty.trim() }); }}>
        <label>{c.hospitalsState}<select value={stateFilter} onChange={e => setStateFilter(e.target.value)}><option value="">{c.hospitalsAll}</option><option>Maharashtra</option></select></label>
        <label>{c.hospitalsDistrict}<input value={district} onChange={e => setDistrict(e.target.value)} placeholder="Pune" maxLength={48} /></label>
        <label>{c.hospitalsSpecialty}<input value={specialty} onChange={e => setSpecialty(e.target.value)} placeholder="Cardiology" maxLength={48} /></label>
        <button className="primary"><Search size={16} /> {c.hospitalsSearch}</button>
      </form>
      <Feedback state={rows} />
      {rows.data?.length === 0 && <p className="muted">{c.hospitalsEmpty}</p>}
      {rows.data?.map(h => (
        <div className="record" key={h.id}>
          <div>
            <strong>{h.name}</strong>
            <small>{h.district}, {h.state} · {h.type}</small>
            <small>{h.specialties}</small>
          </div>
          <span className="pill">Empanelled</span>
        </div>
      ))}
    </section>
  );
}

export function Referrals({ beneficiary, role, profile, refresh }) {
  const c = useCopy();
  const [toHospital, setToHospital] = useState('');
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hospitals = useRows(() => supabase.from('st_hospitals').select('id,name,district,state').eq('empanelled', true).order('name'), []);
  const referrals = useRows(() => supabase.from('st_referrals').select('*, from_hospital:from_hospital_id(name), to_hospital:to_hospital_id(name)').eq('beneficiary_id', beneficiary.id).order('created_at', { ascending: false }), [beneficiary.id]);
  async function refer(event) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: e } = await supabase.from('st_referrals').insert({
        beneficiary_id: beneficiary.id,
        from_hospital_id: profile?.hospital_id || null,
        to_hospital_id: toHospital,
        reason: reason.trim(),
        created_by: profile?.id,
      });
      if (e) throw e;
      setNotice(c.referralsDone);
      setToHospital(''); setReason('');
      refresh();
    } catch (e) { setError(e.message || c.referralsCreate); }
    finally { setBusy(false); }
  }
  async function setStatus(id, status) {
    setBusy(true); setError('');
    try {
      const { error: e } = await supabase.from('st_referrals').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
      if (e) throw e;
      refresh();
    } catch (e) { setError(e.message || c.referralsDone); }
    finally { setBusy(false); }
  }
  const isHospital = role === 'hospital';
  return (
    <section className="panel">
      <h2>{c.referralsTitle}</h2>
      <p className="muted">{c.referralsTitle}</p>
      {isHospital && (
        <form className="stack" onSubmit={refer}>
          <label>{c.referralsHospital}
            <select value={toHospital} onChange={e => setToHospital(e.target.value)} required>
              <option value="">{c.referralsHospital}</option>
              {hospitals.data?.map(h => <option key={h.id} value={h.id}>{h.name} · {h.district}, {h.state}</option>)}
            </select>
          </label>
          <label>{c.referralsReason}<textarea rows={3} maxLength={500} value={reason} onChange={e => setReason(e.target.value)} required placeholder="e.g. Requires cardiology care not available here" /></label>
          <button className="primary" disabled={busy || !toHospital || !reason.trim()}>{c.referralsSubmit}</button>
        </form>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status" className="verified field-note">{notice}</p>}
      <Feedback state={referrals} />
      {referrals.data?.length === 0 && <p className="muted">{c.referralsEmpty}</p>}
      {referrals.data?.map(r => (
        <div className="record" key={r.id}>
          <div>
            <strong>{r.to_hospital?.name || 'Hospital'}</strong>
            <small>From {r.from_hospital?.name || '—'} · {fmtDate(r.created_at)}</small>
            <small>{r.reason}</small>
          </div>
          <span className="pill">{r.status}</span>
          {isHospital && r.status === 'pending' && (
            <span className="actions">
              <button className="secondary" disabled={busy} onClick={() => setStatus(r.id, 'accepted')}>Accept</button>
              <button className="secondary" disabled={busy} onClick={() => setStatus(r.id, 'completed')}>Mark completed</button>
            </span>
          )}
        </div>
      ))}
    </section>
  );
}

export function ReferralInbox({ profile, refresh }) {
  const c = useCopy();
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const rows = useRows(() => supabase.from('st_referrals').select('*, st_beneficiaries(full_name,reference,district), from_hospital:from_hospital_id(name)').eq('to_hospital_id', profile.hospital_id).order('created_at', { ascending: false }).limit(50), [profile.hospital_id]);
  async function setStatus(id, status) {
    setBusy(true); setError(''); setNotice('');
    try {
      const { error: e } = await supabase.from('st_referrals').update({ status, updated_at: new Date().toISOString() }).eq('id', id);
      if (e) throw e;
      setNotice(c.referralsDone);
      refresh();
    } catch (e) { setError(e.message || c.referralsDone); }
    finally { setBusy(false); }
  }
  return (
    <section className="panel">
      <h2>{c.referralsInbox}</h2>
      <p className="muted">{c.referralsInbox}</p>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p role="status" className="verified field-note">{notice}</p>}
      <Feedback state={rows} />
      {rows.data?.length === 0 && <p className="muted">{c.referralsEmpty}</p>}
      {rows.data?.map(r => (
        <div className="record" key={r.id}>
          <div>
            <strong>{r.st_beneficiaries?.full_name}</strong>
            <small>{r.st_beneficiaries?.reference} · {r.st_beneficiaries?.district} · From {r.from_hospital?.name || '—'}</small>
            <small>{r.reason}</small>
          </div>
          <span className="pill">{r.status}</span>
          {r.status === 'pending' && (
            <span className="actions">
              <button className="secondary" disabled={busy} onClick={() => setStatus(r.id, 'accepted')}>Accept</button>
              <button className="secondary" disabled={busy} onClick={() => setStatus(r.id, 'rejected')}>Reject</button>
            </span>
          )}
          {r.status === 'accepted' && <button className="secondary" disabled={busy} onClick={() => setStatus(r.id, 'completed')}>Mark completed</button>}
        </div>
      ))}
    </section>
  );
}

const qrVerifyStatus = {
  valid_test: ['Valid test record', 'This test card is active. It does not establish coverage or identity.'],
  invalid: ['Invalid QR', 'This code is malformed or its signature could not be verified.'],
  expired: ['Expired QR', 'The validity window for this test card has ended.'],
  revoked: ['Revoked card', 'The issuing portal has revoked this test card.'],
  unknown: ['Unknown record', 'The signed code could not be matched to a card.'],
  unavailable: ['Verification service unavailable', 'Please try again later. No result was recorded.'],
};

function qrTokenFrom(value) {
  const trimmed = (value || '').trim();
  if (trimmed.startsWith('st1.')) return trimmed;
  try {
    const url = new URL(trimmed);
    return url.pathname.replace(/\/$/, '') === '/verify' ? url.hash.slice(1) : '';
  } catch { return ''; }
}

function decodeQrImage(source, width, height, canvas) {
  const scale = Math.min(1, 1600 / Math.max(width, height));
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' })?.data;
}

export function VerifyCardQr() {
  const c = useCopy();
  const [cameraOn, setCameraOn] = useState(false);
  const [payload, setPayload] = useState('');
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [decodingImage, setDecodingImage] = useState(false);
  const videoRef = useRef(null);

  useEffect(() => {
    if (!cameraOn) return undefined;
    let cancelled = false;
    let stream;
    let timer;
    const preview = videoRef.current;
    const canvas = document.createElement('canvas');
    async function startCamera() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } });
        if (cancelled) { stream.getTracks().forEach(track => track.stop()); return; }
        preview.srcObject = stream;
        await preview.play();
        if (cancelled) return;
        timer = window.setInterval(() => {
          if (!preview.videoWidth || !preview.videoHeight) return;
          try {
            const scanned = decodeQrImage(preview, preview.videoWidth, preview.videoHeight, canvas);
            if (scanned) { setPayload(scanned); setCameraOn(false); }
          } catch {
            setError(c.qrCaptureError);
            setCameraOn(false);
          }
        }, 250);
      } catch {
        if (cancelled) return;
        setError(c.qrCameraError);
        setCameraOn(false);
      }
    }
    startCamera();
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (preview) preview.srcObject = null;
    };
  }, [cameraOn]);

  async function readImage(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setCameraOn(false); setError(''); setResult(''); setPayload(''); setDecodingImage(true);
    let image;
    try {
      if (file.size > 12 * 1024 * 1024) { setError(c.qrImageError); return; }
      image = await createImageBitmap(file);
      const scanned = decodeQrImage(image, image.width, image.height, document.createElement('canvas'));
      if (scanned) setPayload(scanned);
      else setError(c.qrInvalid);
    } catch { setError(c.qrImageError); }
    finally { image?.close(); setDecodingImage(false); }
  }

  async function verify(event) {
    event.preventDefault();
    const token = qrTokenFrom(payload);
    if (!token) { setResult('invalid'); return; }
    setBusy(true); setError(''); setResult('');
    try {
      const { data, error: e } = await supabase.rpc('st_verify_card', { token });
      setResult(!e && Object.hasOwn(qrVerifyStatus, data) ? data : 'unavailable');
    } catch { setResult('unavailable'); }
    finally { setBusy(false); }
  }

  const ResultIcon = result === 'valid_test' ? ShieldCheck : ShieldAlert;
  return (
    <section className="panel" aria-label={c.qrTitle}>
      <h2>{c.qrTitle}</h2>
      <p className="muted">{c.qrPaste}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <form className="stack" onSubmit={verify}>
        <div className="actions">
          <button type="button" className="secondary" disabled={busy || decodingImage} onClick={() => { if (!cameraOn) { setResult(''); setError(''); setPayload(''); } setCameraOn(!cameraOn); }}>
            <Camera size={16} /> {cameraOn ? c.qrStop : c.qrScan}
          </button>
        </div>
        {cameraOn && <video ref={videoRef} playsInline muted aria-label={c.qrTitle} className="camera-preview qr-scanner-preview" />}
        <label>{c.qrUpload}<input type="file" accept="image/*" onChange={readImage} disabled={busy || decodingImage} /></label>
        {decodingImage && <p role="status">{c.loading}</p>}
        <label>{c.qrPaste}
          <textarea rows={3} maxLength={512} spellCheck={false} placeholder={c.qrPaste} value={payload} disabled={busy || decodingImage} onChange={e => { setPayload(e.target.value); setResult(''); setError(''); }} required />
        </label>
        <button className="primary" disabled={busy || decodingImage || !payload.trim()}><ShieldCheck size={16} /> {busy ? c.loading : c.qrCheck}</button>
      </form>
      <div role="status" aria-live="polite">
        {result && (
          <div className={`verification-result ${result === 'valid_test' ? 'valid' : ''}`}>
            <ResultIcon size={23} />
            <div><strong>{qrVerifyStatus[result][0]}</strong><p>{qrVerifyStatus[result][1]}</p></div>
          </div>
        )}
      </div>
    </section>
  );
}
