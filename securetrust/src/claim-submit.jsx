import React, { useState, useEffect } from 'react';
import { FileText, Send, X } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';

const claimTypes = ['hospitalization', 'daycare', 'pre_post', 'critical'];

function makeReference() {
  const rand = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `CLM-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

export function ClaimSubmit({ embedded = false, onSubmitted }) {
  const c = useCopy();
  const [beneficiaryId, setBeneficiaryId] = useState(null);
  const [members, setMembers] = useState([]);
  const [hospitals, setHospitals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(!embedded);

  const [claimType, setClaimType] = useState('hospitalization');
  const [hospitalId, setHospitalId] = useState('');
  const [hospitalName, setHospitalName] = useState('');
  const [memberId, setMemberId] = useState('');
  const [admissionDate, setAdmissionDate] = useState('');
  const [dischargeDate, setDischargeDate] = useState('');
  const [amount, setAmount] = useState('');
  const [remarks, setRemarks] = useState('');

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) return;

        const { data: bens } = await supabase
          .from('st_beneficiaries')
          .select('id')
          .eq('owner_id', userData.user.id)
          .limit(1);

        if (bens && bens.length > 0) {
          setBeneficiaryId(bens[0].id);
          const { data: mems } = await supabase
            .from('st_members')
            .select('id, full_name, relationship')
            .eq('beneficiary_id', bens[0].id)
            .order('full_name');
          if (active) setMembers(mems || []);
        }

        const { data: hosps } = await supabase
          .from('st_hospitals')
          .select('id, name, district, state')
          .eq('empanelled', true)
          .order('name')
          .limit(100);
        if (active) setHospitals(hosps || []);
      } catch (e) {
        if (active) setError(e.message || c.claimError);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => { active = false; };
  }, []);

  const typeLabel = (t) => ({
    hospitalization: c.claimTypeHospitalization,
    daycare: c.claimTypeDaycare,
    pre_post: c.claimTypePrePost,
    critical: c.claimTypeCritical,
  }[t] || t);

  async function submit(event) {
    event.preventDefault();
    if (!beneficiaryId) {
      setError(c.claimNoBeneficiary);
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt < 1 || amt > 1000000) {
      setError(c.claimInvalidAmount);
      return;
    }
    if (admissionDate && dischargeDate && dischargeDate < admissionDate) {
      setError(c.claimInvalidDates);
      return;
    }
    const selectedHospital = hospitals.find(h => h.id === hospitalId);
    const finalHospitalName = selectedHospital ? selectedHospital.name : hospitalName.trim();

    setBusy(true);
    setError('');
    setNotice('');
    try {
      const reference = makeReference();
      const { data, error: err } = await supabase
        .from('st_claims')
        .insert({
          beneficiary_id: beneficiaryId,
          member_id: memberId || null,
          claim_type: claimType,
          hospital_id: selectedHospital ? selectedHospital.id : null,
          hospital_name: finalHospitalName || null,
          admission_date: admissionDate || null,
          discharge_date: dischargeDate || null,
          amount_claimed: amt,
          status: 'submitted',
          claim_reference: reference,
          remarks: remarks.trim() || null,
        })
        .select()
        .single();
      if (err) throw err;
      setNotice(`${c.claimSubmitted} ${c.claimReference}: ${data.claim_reference || reference}`);
      setClaimType('hospitalization');
      setHospitalId('');
      setHospitalName('');
      setMemberId('');
      setAdmissionDate('');
      setDischargeDate('');
      setAmount('');
      setRemarks('');
      if (onSubmitted) onSubmitted(data);
    } catch (e) {
      setError(e.message || c.claimError);
    } finally {
      setBusy(false);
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
      <p className="section-label"><span />{c.claimSubmitTitle}</p>
      {embedded ? <h2>{c.claimSubmitTitle}</h2> : <h1>{c.claimSubmitTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.claimSubmitIntro}</p>
        <p className="muted">{c.claimSubmitNote}</p>

        {!open ? (
          <button className="primary" onClick={() => setOpen(true)}>
            <FileText size={16} /> {c.claimNewClaim}
          </button>
        ) : (
          <form className="stack" onSubmit={submit}>
            <label>
              {c.claimType}
              <select value={claimType} onChange={e => setClaimType(e.target.value)} disabled={busy}>
                {claimTypes.map(t => <option key={t} value={t}>{typeLabel(t)}</option>)}
              </select>
            </label>
            <label>
              {c.claimHospital}
              <select value={hospitalId} onChange={e => setHospitalId(e.target.value)} disabled={busy}>
                <option value="">{c.claimHospitalPlaceholder}</option>
                {hospitals.map(h => (
                  <option key={h.id} value={h.id}>{h.name} — {h.district}, {h.state}</option>
                ))}
              </select>
            </label>
            {!hospitalId && (
              <label>
                {c.claimHospitalFreeText}
                <input
                  type="text"
                  value={hospitalName}
                  onChange={e => setHospitalName(e.target.value)}
                  maxLength={150}
                  disabled={busy}
                />
              </label>
            )}
            <label>
              {c.claimMember}
              <select value={memberId} onChange={e => setMemberId(e.target.value)} disabled={busy}>
                <option value="">{c.claimMemberPlaceholder}</option>
                {members.map(m => (
                  <option key={m.id} value={m.id}>{m.full_name} ({m.relationship})</option>
                ))}
              </select>
            </label>
            <label>
              {c.claimAdmission}
              <input type="date" value={admissionDate} onChange={e => setAdmissionDate(e.target.value)} disabled={busy} />
            </label>
            <label>
              {c.claimDischarge}
              <input type="date" value={dischargeDate} onChange={e => setDischargeDate(e.target.value)} disabled={busy} />
            </label>
            <label>
              {c.claimAmount}
              <input
                type="number"
                inputMode="numeric"
                min="1"
                max="1000000"
                step="1"
                value={amount}
                onChange={e => setAmount(e.target.value.replace(/[^\d]/g, ''))}
                required
                disabled={busy}
              />
            </label>
            <label>
              {c.claimRemarks}
              <textarea
                rows={3}
                value={remarks}
                onChange={e => setRemarks(e.target.value)}
                maxLength={500}
                disabled={busy}
                placeholder={c.claimRemarksPlaceholder}
              />
            </label>
            <div className="actions">
              <button className="primary" disabled={busy || !amount}>
                <Send size={16} /> {busy ? c.loading : c.claimSubmit}
              </button>
              {embedded && (
                <button type="button" className="secondary" onClick={() => setOpen(false)} disabled={busy}>
                  <X size={16} /> {c.claimCancel}
                </button>
              )}
            </div>
          </form>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
      </section>
    </Wrapper>
  );
}
