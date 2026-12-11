import React, { useState, useEffect } from 'react';
import { ShieldCheck, Smartphone } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';
import { security, securityError } from './security-api';

export function AbhaLink({ embedded = false }) {
  const c = useCopy();
  const [beneficiaryId, setBeneficiaryId] = useState(null);
  const [beneficiary, setBeneficiary] = useState(null);
  const [existingLink, setExistingLink] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const [abhaId, setAbhaId] = useState('');
  const [abhaName, setAbhaName] = useState('');
  const [abhaDob, setAbhaDob] = useState('');
  const [abhaGender, setAbhaGender] = useState('');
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

          const { data: link } = await supabase
            .from('st_abha_links')
            .select('*')
            .eq('beneficiary_id', bens[0].id)
            .maybeSingle();

          if (active) setExistingLink(link);
        }
      } catch (e) {
        if (active) setError(e.message || c.abhaError);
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
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data: profile } = await supabase
        .from('st_profiles')
        .select('mobile')
        .eq('id', (await supabase.auth.getUser()).data.user.id)
        .single();

      if (!profile?.mobile) {
        setError(c.abhaNoMobile);
        setBusy(false);
        return;
      }

      await security('mobile_otp_send', { mobile: profile.mobile, purpose: 'card_download' });
      setOtpSent(true);
      setNotice(c.abhaOtpSent);
    } catch (e) {
      setError(securityError(e));
    } finally {
      setBusy(false);
    }
  }

  async function linkAbha(event) {
    event.preventDefault();
    if (!beneficiaryId) {
      setError(c.abhaNoBeneficiary);
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data: profile } = await supabase
        .from('st_profiles')
        .select('mobile')
        .eq('id', (await supabase.auth.getUser()).data.user.id)
        .single();

      if (!profile?.mobile) {
        setError(c.abhaNoMobile);
        setBusy(false);
        return;
      }

      await security('mobile_otp_verify', { mobile: profile.mobile, code: otpCode, purpose: 'card_download' });

      const { data, error: err } = await supabase
        .from('st_abha_links')
        .upsert({
          beneficiary_id: beneficiaryId,
          abha_id: abhaId.trim(),
          abha_name: abhaName.trim() || null,
          abha_dob: abhaDob || null,
          abha_gender: abhaGender || null,
          status: 'verified',
          verified_at: new Date().toISOString(),
        }, { onConflict: 'beneficiary_id' })
        .select()
        .single();

      if (err) throw err;
      setExistingLink(data);
      setNotice(c.abhaLinked);
      setOtpSent(false);
      setOtpCode('');
    } catch (e) {
      setError(securityError(e));
    } finally {
      setBusy(false);
    }
  }

  async function unlinkAbha() {
    if (!confirm(c.abhaUnlinkConfirm)) return;
    setBusy(true);
    setError('');
    try {
      const { error: err } = await supabase
        .from('st_abha_links')
        .delete()
        .eq('beneficiary_id', beneficiaryId);
      if (err) throw err;
      setExistingLink(null);
      setNotice(c.abhaUnlinked);
    } catch (e) {
      setError(e.message || c.abhaError);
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
      <p className="section-label"><span />{c.abhaTitle}</p>
      {embedded ? <h2>{c.abhaTitle}</h2> : <h1>{c.abhaTitle}</h1>}
      <section className="panel">
        <p className="muted">{c.abhaIntro}</p>
        <p className="muted">{c.abhaNote}</p>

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
            <button className="secondary" onClick={unlinkAbha} disabled={busy}>
              {c.abhaUnlink}
            </button>
          </div>
        ) : (
          <div>
            <form className="stack" onSubmit={sendOtp}>
              <label>
                {c.abhaIdLabel}
                <input
                  type="text"
                  value={abhaId}
                  onChange={e => setAbhaId(e.target.value)}
                  placeholder="ABHA-XXXX-XXXX-XXXX"
                  maxLength={20}
                  required
                  disabled={busy}
                />
              </label>
              <label>
                {c.abhaNameLabel}
                <input
                  type="text"
                  value={abhaName}
                  onChange={e => setAbhaName(e.target.value)}
                  maxLength={100}
                  disabled={busy}
                />
              </label>
              <label>
                {c.abhaDobLabel}
                <input
                  type="date"
                  value={abhaDob}
                  onChange={e => setAbhaDob(e.target.value)}
                  disabled={busy}
                />
              </label>
              <label>
                {c.abhaGenderLabel}
                <select value={abhaGender} onChange={e => setAbhaGender(e.target.value)} disabled={busy}>
                  <option value="">{c.abhaNotSpecified}</option>
                  <option value="Female">{c.abhaFemale}</option>
                  <option value="Male">{c.abhaMale}</option>
                  <option value="Other">{c.abhaOther}</option>
                </select>
              </label>
              {!otpSent ? (
                <button className="primary" disabled={busy || !abhaId.trim()}>
                  <Smartphone size={16} /> {busy ? c.loading : c.abhaSendOtp}
                </button>
              ) : (
                <div>
                  <p className="field-note">{c.abhaOtpSent}</p>
                </div>
              )}
            </form>

            {otpSent && (
              <form className="stack" onSubmit={linkAbha}>
                <label>
                  {c.abhaOtpLabel}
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
                  <ShieldCheck size={16} /> {busy ? c.loading : c.abhaLink}
                </button>
              </form>
            )}
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p role="status" className="field-note">{notice}</p>}
      </section>

      <section className="panel">
        <h2>{c.abhaHowTo}</h2>
        <ol>
          <li>{c.abhaStep1}</li>
          <li>{c.abhaStep2}</li>
          <li>{c.abhaStep3}</li>
          <li>{c.abhaStep4}</li>
        </ol>
        <p className="muted">{c.abhaDisclaimer}</p>
      </section>
    </Wrapper>
  );
}
