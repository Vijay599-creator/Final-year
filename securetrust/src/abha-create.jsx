import React, { useState, useEffect } from 'react';
import { ShieldCheck, Smartphone, IdCard } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { security, securityError } from './security-api';

function makeDemoAbhaId() {
  const seg = () => Math.floor(1000 + Math.random() * 9000).toString();
  return `ABHA-${seg()}-${seg()}-${seg()}`;
}

export function AbhaCreate({ embedded = false, onCreated }) {
  const c = useCopy();
  const [beneficiaryId, setBeneficiaryId] = useState(null);
  const [beneficiary, setBeneficiary] = useState(null);
  const [existingLink, setExistingLink] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [fullName, setFullName] = useState('');
  const [dob, setDob] = useState('');
  const [gender, setGender] = useState('');
  const [mobile, setMobile] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState('');

  useEffect(() => {
    let active = true;
    async function loadData() {
      try {
        const { data: userData } = await supabase.auth.getUser();
        if (!userData?.user) return;

        const { data: bens } = await supabase
          .from('st_beneficiaries')
          .select('id, full_name, state, district, reference')
          .eq('owner_id', userData.user.id)
          .limit(1);

        if (bens && bens.length > 0) {
          setBeneficiaryId(bens[0].id);
          setBeneficiary(bens[0]);
          setFullName(bens[0].full_name || '');

          const { data: link } = await supabase
            .from('st_abha_links')
            .select('*')
            .eq('beneficiary_id', bens[0].id)
            .maybeSingle();
          if (active) setExistingLink(link);
        }

        const { data: profile } = await supabase
          .from('st_profiles')
          .select('mobile')
          .eq('id', userData.user.id)
          .maybeSingle();
        if (active && profile?.mobile) {
          setMobile(profile.mobile.replace(/^\+91/, ''));
        }
      } catch (e) {
        if (active) setError(e.message || c.abhaCreateError);
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => { active = false; };
  }, []);

  async function sendOtp(event) {
    event.preventDefault();
    if (!beneficiaryId) {
      setError(c.abhaNoBeneficiary);
      return;
    }
    const digits = mobile.replace(/\D/g, '');
    if (digits.length !== 10) {
      setError(c.abhaCreateInvalidMobile);
      return;
    }
    if (!dob) {
      setError(c.abhaCreateInvalidDob);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await security('mobile_otp_send', { mobile: `+91${digits}`, purpose: 'card_download' });
      setOtpSent(true);
      setNotice(c.abhaCreateOtpSent);
    } catch (e) {
      setError(securityError(e));
    } finally {
      setBusy(false);
    }
  }

  async function createAbha(event) {
    event.preventDefault();
    if (!beneficiaryId) {
      setError(c.abhaNoBeneficiary);
      return;
    }
    const digits = mobile.replace(/\D/g, '');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await security('mobile_otp_verify', { mobile: `+91${digits}`, code: otpCode, purpose: 'card_download' });

      const demoId = makeDemoAbhaId();
      const { data, error: err } = await supabase
        .from('st_abha_links')
        .upsert({
          beneficiary_id: beneficiaryId,
          abha_id: demoId,
          abha_name: fullName.trim() || null,
          abha_dob: dob || null,
          abha_gender: gender || null,
          status: 'verified',
          verified_at: new Date().toISOString(),
        }, { onConflict: 'beneficiary_id' })
        .select()
        .single();

      if (err) throw err;
      setExistingLink(data);
      setNotice(c.abhaCreated);
      setOtpSent(false);
      setOtpCode('');
      if (onCreated) onCreated(data);
    } catch (e) {
      setError(securityError(e));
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
      <p className="section-label"><span />{c.abhaCreateTitle}</p>
      {embedded ? <h2>{c.abhaCreateTitle}</h2> : <h1>{c.abhaCreateTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.abhaCreateIntro}</p>
        <p className="muted">{c.abhaCreateNote}</p>

        {beneficiary && (
          <div className="beneficiary-info">
            <h3>{c.abhaBeneficiary}</h3>
            <p><strong>{beneficiary.full_name}</strong></p>
            <p className="muted">{beneficiary.reference} · {beneficiary.district}, {beneficiary.state}</p>
          </div>
        )}

        {existingLink ? (
          <div className="abha-linked">
            <div className="linked-status">
              <ShieldCheck size={24} />
              <div>
                <strong>{c.abhaLinkedStatus}</strong>
                <p>{c.abhaIdLabel} {existingLink.abha_id}</p>
                {existingLink.abha_name && <p>{c.abhaNameLabel} {existingLink.abha_name}</p>}
                {existingLink.abha_dob && <p>{c.abhaDobLabel} {new Date(existingLink.abha_dob).toLocaleDateString()}</p>}
                {existingLink.abha_gender && <p>{c.abhaGenderLabel} {existingLink.abha_gender}</p>}
                <p className="muted">{c.abhaLinkedAt} {new Date(existingLink.linked_at).toLocaleDateString()}</p>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <form className="stack" onSubmit={sendOtp}>
              <label>
                {c.abhaCreateName}
                <input
                  type="text"
                  value={fullName}
                  onChange={e => setFullName(e.target.value)}
                  maxLength={100}
                  required
                  disabled={busy || otpSent}
                />
              </label>
              <label>
                {c.abhaCreateDob}
                <input
                  type="date"
                  value={dob}
                  onChange={e => setDob(e.target.value)}
                  required
                  disabled={busy || otpSent}
                />
              </label>
              <label>
                {c.abhaCreateGender}
                <select value={gender} onChange={e => setGender(e.target.value)} disabled={busy || otpSent}>
                  <option value="">{c.abhaNotSpecified}</option>
                  <option value="Female">{c.abhaFemale}</option>
                  <option value="Male">{c.abhaMale}</option>
                  <option value="Other">{c.abhaOther}</option>
                </select>
              </label>
              <label>
                {c.abhaCreateMobile}
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  value={mobile}
                  onChange={e => setMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  maxLength={10}
                  required
                  disabled={busy || otpSent}
                />
                <span className="field-note">{c.abhaCreateMobileHint}</span>
              </label>
              {!otpSent ? (
                <button className="primary" disabled={busy || !fullName.trim() || !dob || mobile.length !== 10}>
                  <Smartphone size={16} /> {busy ? c.loading : c.abhaCreateSendOtp}
                </button>
              ) : (
                <div>
                  <p className="field-note">{c.abhaCreateOtpSent}</p>
                  <button type="button" className="secondary" onClick={() => { setOtpSent(false); setOtpCode(''); }} disabled={busy}>
                    {c.abhaCreateChangeNumber}
                  </button>
                </div>
              )}
            </form>

            {otpSent && (
              <form className="stack" onSubmit={createAbha} style={{ marginTop: 12 }}>
                <label>
                  {c.abhaCreateOtpLabel}
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    pattern="[0-9]{6}"
                    value={otpCode}
                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, ''))}
                    required
                    disabled={busy}
                  />
                </label>
                <button className="primary" disabled={busy || otpCode.length < 6}>
                  <IdCard size={16} /> {busy ? c.loading : c.abhaCreateVerify}
                </button>
              </form>
            )}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
        <p className="muted" style={{ marginTop: 12 }}>{c.abhaCreateDisclaimer}</p>
      </section>
    </Wrapper>
  );
}
