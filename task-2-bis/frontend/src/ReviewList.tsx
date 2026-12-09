import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { api } from './api';
import { caseKinds, caseStatus, type CaseKind } from './caseStatus';

export type ReviewSummary = {
  reference: string;
  status: string;
  kind: CaseKind;
  memberName: string;
  familyReference: string;
  scheme: string;
  state: string;
  district: string;
  score: number | null;
  submittedAt: string;
};
type Lookup = 'REFERENCE_ID' | 'FAMILY_ID' | 'IDENTITY';
const byOptions: Record<Lookup, string> = {
  REFERENCE_ID: 'Reference ID',
  FAMILY_ID: 'Family ID',
  IDENTITY: 'Synthetic identity',
};

export function ReviewList({ statusLookup = false }: { statusLookup?: boolean }) {
  const [by, setBy] = useState<Lookup>('REFERENCE_ID');
  const [query, setQuery] = useState('');
  const [params, setParams] = useState<string | null>(statusLookup ? null : '');
  const [version, setVersion] = useState(0);
  const [rows, setRows] = useState<ReviewSummary[] | null>(null);
  const [busy, setBusy] = useState(!statusLookup);
  const [error, setError] = useState('');

  const endpoint = statusLookup ? '/review/status' : '/review/worklist';
  useEffect(() => {
    if (params === null) return;
    let active = true;
    api<ReviewSummary[]>(endpoint + params).then(result => {
      if (active) setRows(result);
    }).catch((err: Error) => {
      if (active) setError(err.message);
    }).finally(() => {
      if (active) setBusy(false);
    });
    return () => { active = false; };
  }, [endpoint, params, version]);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const filters = new URLSearchParams({ by, query: query.trim() });
    if (statusLookup) filters.set('scheme', String(data.get('scheme')));
    setRows(null);
    setError('');
    setBusy(true);
    setParams('?' + filters.toString());
    setVersion(current => current + 1);
  }

  return (
    <section className="review-body" aria-labelledby="review-list-heading">
      <h2 id="review-list-heading">{statusLookup ? 'Card status' : 'Pending worklist'}</h2>
      <p className="muted">{statusLookup ? 'Look up a request in your assigned state.' : 'Review the e-KYC cases awaiting your decision.'}</p>
      <form className="review-search" onSubmit={search}>
        {statusLookup && <label>Scheme<select name="scheme"><option value="PMJAY">PMJAY</option></select></label>}
        <label>Search by<select value={by} onChange={event => { setBy(event.target.value as Lookup); setQuery(''); }}>
          {Object.entries(byOptions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label className="review-query">Search value<input value={query} onChange={event => setQuery(event.target.value)}
          placeholder={by === 'FAMILY_ID' ? 'DEMO-FAM-001' : by === 'IDENTITY' ? 'DEMO-ID-001' : 'Enter a request reference'}
          maxLength={80} required={statusLookup} /></label>
        <button className="outline" disabled={busy || (statusLookup && !query.trim())}><Search size={17} /> Search</button>
      </form>
      {busy && <p role="status" className="muted">Loading cases…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="review-results" aria-live="polite">
        {rows?.length === 0 && <p className="muted">No matching cases.</p>}
        {rows && rows.length > 0 && <p className="field-note">{rows.length === 100 ? 'Showing up to 100' : rows.length} {rows.length === 1 ? 'case' : 'cases'}</p>}
        {rows?.map(row => (
          <Link className="review-row" key={row.reference} to={'/review/cases/' + row.reference}
            state={{ from: statusLookup ? '/review/status' : '/review' }}>
            <span><strong>{row.memberName}</strong><span className="review-row-ref">{caseKinds[row.kind]} · {row.familyReference}</span>
              <span className="review-row-ref">{row.reference}</span></span>
            <span className="review-row-state"><strong>{caseStatus(row.status)}</strong>
              {row.score !== null && <span>{row.score}% match</span>}
            </span>
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        ))}
      </div>
    </section>
  );
}
