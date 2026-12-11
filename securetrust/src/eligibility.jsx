import React, { useState, useEffect } from 'react';
import { Search, User, IdCard, Smartphone, AlertTriangle, ShieldCheck } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';

export function EligibilityCheck() {
  const c = useCopy();
  const [criterion, setCriterion] = useState('FAMILY_ID');
  const [input, setInput] = useState('');
  const [state, setState] = useState('');
  const [district, setDistrict] = useState('');
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const criteria = [
    ['FAMILY_ID', c.eligFamilyId, 'ST-…'],
    ['NAME', c.eligName, c.eligPlaceholder],
    ['STATE_ID', c.eligStateId, c.eligPlaceholder],
    ['MOBILE', c.eligMobile, '+91 98765 43210'],
  ];

  async function search(event) {
    event.preventDefault();
    setError('');
    setResults(null);
    setLoading(true);

    try {
      let q = supabase
        .from('st_beneficiaries')
        .select('id, reference, full_name, state, district, scheme, sub_scheme, locality_type, locality, state_id, created_at, st_cards(id, status, issued_at, expires_at)')
        .order('created_at', { ascending: false })
        .limit(20);

      const needle = input.trim().replace(/[%_\\]/g, '');

      if (criterion === 'FAMILY_ID') {
        q = q.ilike('reference', `${needle}%`);
      } else if (criterion === 'NAME') {
        q = q.ilike('full_name', `%${needle}%`);
      } else if (criterion === 'STATE_ID') {
        q = q.ilike('state_id', `%${needle}%`);
      } else if (criterion === 'MOBILE') {
        const digits = needle.replace(/\D/g, '');
        q = q.or(`state_id.ilike.%${digits}%,reference.ilike.%${digits}%`);
      }

      if (state) q = q.eq('state', state);
      if (district) q = q.ilike('district', `%${district}%`);

      const { data, error: err } = await q;
      if (err) throw err;
      setResults(data || []);
    } catch (e) {
      setError(e.message || c.eligError);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="wrap inner-page narrow" id="main">
      <p className="section-label"><span />{c.eligTitle}</p>
      <h1>{c.eligTitle}</h1>
      <section className="panel">
        <p className="muted">{c.eligIntro}</p>
        <p className="muted">{c.eligNote}</p>
        <form className="stack" onSubmit={search}>
          <label>
            {c.eligSearchBy}
            <select value={criterion} onChange={e => { setCriterion(e.target.value); setInput(''); }}>
              {criteria.map(([v, label, placeholder]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
          <label>
            {c.eligSearchValue}
            <input
              type={criterion === 'MOBILE' ? 'tel' : 'text'}
              inputMode={criterion === 'MOBILE' ? 'tel' : 'text'}
              autoComplete="off"
              spellCheck={false}
              placeholder={criteria.find(c => c[0] === criterion)[2]}
              value={input}
              onChange={e => setInput(e.target.value)}
              maxLength={50}
              required
            />
          </label>
          <label>{c.eligState}
            <select value={state} onChange={e => setState(e.target.value)}>
              <option value="">{c.eligAllStates}</option>
              <option>Maharashtra</option>
              <option>Uttar Pradesh</option>
              <option>Bihar</option>
              <option>West Bengal</option>
              <option>Madhya Pradesh</option>
            </select>
          </label>
          <label>{c.eligDistrict}
            <input value={district} onChange={e => setDistrict(e.target.value)} placeholder="Pune" maxLength={48} />
          </label>
          <button className="primary" disabled={loading}>
            <Search size={16} /> {loading ? c.loading : c.eligCheck}
          </button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {results !== null && results.length === 0 && !loading && <p className="muted">{c.eligNoResults}</p>}
        {results && results.length > 0 && (
          <div>
            <h3>{c.eligResults}</h3>
            {results.map(b => (
              <div className="record" key={b.id}>
                <div>
                  <div>
                    <strong>{b.full_name}</strong>
                    <small>{b.reference}</small>
                  </div>
                  <p>{b.district}, {b.state} · {b.scheme} · {b.sub_scheme}</p>
                  {b.locality && <p className="muted">{b.locality_type} · {b.locality}</p>}
                  {b.state_id && <p className="muted">{c.eligStateIdLabel} {b.state_id}</p>}
                </div>
                <div className="eligibility-badge">
                  <ShieldCheck size={16} />
                  <span>{c.eligEligible}</span>
                </div>
                {b.st_cards && b.st_cards.length > 0 && (
                  <div className="card-status">
                    {b.st_cards.map(card => (
                      <div key={card.id} className="card-item">
                        <span>{c.eligCard}</span>
                        <span className={`pill ${card.status}`}>{card.status}</span>
                        <small>{c.eligIssued} {new Date(card.issued_at).toLocaleDateString()}</small>
                        <small>{c.eligExpires} {new Date(card.expires_at).toLocaleDateString()}</small>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      <section className="panel">
        <h2>{c.eligHowTo}</h2>
        <ol>
          <li>{c.eligStep1}</li>
          <li>{c.eligStep2}</li>
          <li>{c.eligStep3}</li>
          <li>{c.eligStep4}</li>
        </ol>
        <p className="muted">{c.eligDisclaimer}</p>
      </section>
    </main>
  );
}
