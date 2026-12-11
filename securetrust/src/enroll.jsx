import React, { useState, useEffect } from 'react';
import { UserPlus, ArrowRight } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { useActions, ActionsError } from './bis-workflows';

const STATES = ['Maharashtra', 'Uttar Pradesh', 'Bihar', 'West Bengal', 'Madhya Pradesh', 'Rajasthan', 'Gujarat', 'Karnataka', 'Tamil Nadu', 'Kerala'];

export function Enroll({ embedded = false, onEnrolled }) {
  const c = useCopy();
  const [existing, setExisting] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const { act, pending, error } = useActions(() => {});

  const [fullName, setFullName] = useState('');
  const [state, setState] = useState('Maharashtra');
  const [district, setDistrict] = useState('');
  const [localityType, setLocalityType] = useState('Rural');
  const [locality, setLocality] = useState('');
  const [stateId, setStateId] = useState('');
  const [gender, setGender] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [identityRef, setIdentityRef] = useState('');

  useEffect(() => {
    let active = true;
    async function loadExisting() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) return;
        const { data } = await supabase
          .from('st_beneficiaries')
          .select('id, reference, full_name, state, district')
          .eq('owner_id', userData.user.id)
          .maybeSingle();
        if (active) setExisting(data || null);
      } catch {
        // ignore — form will still render
      } finally {
        if (active) setLoading(false);
      }
    }
    loadExisting();
    return () => { active = false; };
  }, []);

  async function submit(event) {
    event.preventDefault();
    setNotice('');
    const payload = {
      full_name: fullName.trim(),
      state,
      district: district.trim(),
      locality_type: localityType,
      locality: locality.trim() || null,
      state_id: stateId.trim() || null,
      gender: gender || null,
      birth_year: birthYear ? Number(birthYear) : null,
      identity_ref: identityRef.trim() || null,
    };
    const id = await act('enroll', null, JSON.stringify(payload));
    if (id) {
      setNotice(c.enrollDone);
      setExisting({ id, full_name: payload.full_name, state: payload.state, district: payload.district });
      if (onEnrolled) onEnrolled(id);
    }
  }

  const Wrapper = embedded ? 'div' : 'main';
  const wrapperProps = embedded ? {} : { className: 'wrap inner-page narrow', id: 'main' };

  if (loading) {
    return (
      <Wrapper {...wrapperProps}>
        <p role="status">{c.loading}</p>
      </Wrapper>
    );
  }

  return (
    <Wrapper {...wrapperProps}>
      <p className="section-label"><span />{c.enrollTitle}</p>
      {embedded ? <h2>{c.enrollTitle}</h2> : <h1>{c.enrollTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.enrollIntro}</p>
        <p className="muted">{c.enrollNote}</p>

        {existing ? (
          <div>
            <p role="status">{c.enrollExisting}</p>
            <div className="beneficiary-info">
              <p><strong>{existing.full_name}</strong></p>
              <p className="muted">{existing.reference ? `${existing.reference} · ` : ''}{existing.district}, {existing.state}</p>
            </div>
            <a className="primary" href="/">
              {c.enrollViewRecord} <ArrowRight size={16} />
            </a>
          </div>
        ) : (
          <form className="stack" onSubmit={submit}>
            <label>
              {c.enrollName}
              <input
                type="text"
                value={fullName}
                onChange={e => setFullName(e.target.value)}
                maxLength={100}
                required
                disabled={pending}
                autoComplete="name"
              />
            </label>
            <label>
              {c.enrollState}
              <select value={state} onChange={e => setState(e.target.value)} disabled={pending}>
                {STATES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
            <label>
              {c.enrollDistrict}
              <input
                type="text"
                value={district}
                onChange={e => setDistrict(e.target.value)}
                maxLength={60}
                required
                disabled={pending}
                placeholder="Pune"
              />
            </label>
            <label>
              {c.enrollLocalityType}
              <select value={localityType} onChange={e => setLocalityType(e.target.value)} disabled={pending}>
                <option value="Rural">{c.enrollRural}</option>
                <option value="Urban">{c.enrollUrban}</option>
              </select>
            </label>
            <label>
              {c.enrollLocality}
              <input
                type="text"
                value={locality}
                onChange={e => setLocality(e.target.value)}
                maxLength={80}
                disabled={pending}
              />
            </label>
            <label>
              {c.enrollStateId}
              <input
                type="text"
                value={stateId}
                onChange={e => setStateId(e.target.value)}
                maxLength={40}
                disabled={pending}
              />
            </label>
            <label>
              {c.enrollGender}
              <select value={gender} onChange={e => setGender(e.target.value)} disabled={pending}>
                <option value="">{c.detailNotSpecified}</option>
                <option value="Female">{c.detailFemale}</option>
                <option value="Male">{c.detailMale}</option>
                <option value="Other">{c.detailOther}</option>
              </select>
            </label>
            <label>
              {c.enrollBirthYear}
              <input
                type="text"
                inputMode="numeric"
                value={birthYear}
                onChange={e => setBirthYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                maxLength={4}
                disabled={pending}
                placeholder="1990"
              />
            </label>
            <label>
              {c.enrollIdentityRef}
              <input
                type="text"
                value={identityRef}
                onChange={e => setIdentityRef(e.target.value)}
                maxLength={40}
                disabled={pending}
                placeholder="DEMO-ID-001"
              />
            </label>
            <button className="primary" disabled={pending || !fullName.trim() || !district.trim()}>
              <UserPlus size={16} /> {pending ? c.loading : c.enrollSubmit}
            </button>
            <ActionsError error={error} />
          </form>
        )}

        {notice && <p role="status" className="field-note">{notice}</p>}
      </section>

      <section className="panel">
        <h2>{c.enrollHowTo}</h2>
        <ol>
          <li>{c.enrollStep1}</li>
          <li>{c.enrollStep2}</li>
          <li>{c.enrollStep3}</li>
          <li>{c.enrollStep4}</li>
        </ol>
        <p className="muted">{c.enrollDisclaimer}</p>
      </section>
    </Wrapper>
  );
}
