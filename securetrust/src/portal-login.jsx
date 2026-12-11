import React, { useEffect, useRef, useState } from 'react';
import { Auth } from '@supabase/auth-ui-react';
import { ThemeSupa } from '@supabase/auth-ui-shared';
import { LockKeyhole, RefreshCcw, Smartphone, IdCard, Fingerprint, Eye, EyeOff, ShieldCheck, Loader2 } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { AlternativeSignIn } from './account-security';
import { acceptSession, security, securityError } from './security-api';
import { startAuthentication } from '@simplewebauthn/browser';
import { authError } from './session';

const appearance={theme:ThemeSupa,style:{message:{overflowWrap:'anywhere'}},variables:{default:{colors:{brand:'#194b80',brandAccent:'#10385f',inputBorder:'#cdd5df',inputBorderFocus:'#21578e',inputText:'#1c2c42',messageText:'#273b51'},radii:{borderRadiusButton:'4px',inputBorderRadius:'4px'},space:{buttonPadding:'10px 14px',inputPadding:'10px 12px'}}}};
const localization={variables:{sign_up:{confirmation_text:'Check your inbox for the confirmation link, then return here and sign in.'}}};

function OtpBoxes({value,onChange,disabled,label}) {
  const refs=useRef([]);
  function setDigit(index,raw) {
    const digits=raw.replace(/\D/g,'');
    if(!digits)return;
    const next=value.split('');
    let cursor=index;
    for(const digit of digits){
      if(cursor>5)break;
      next[cursor]=digit;cursor++;
    }
    onChange(next.join(''));
    const focusIndex=Math.min(cursor,5);
    refs.current[focusIndex]?.focus();
  }
  function handleKey(index,event) {
    if(event.key==='Backspace'&&!value[index]&&index>0)refs.current[index-1]?.focus();
  }
  return <fieldset className="otp-boxes">
    <legend>{label}</legend>
    <div className="otp-row">
      {[0,1,2,3,4,5].map(index=><input key={index} ref={el=>{refs.current[index]=el;}} type="text" inputMode="numeric" autoComplete={index===0?'one-time-code':'off'} maxLength={index===0?6:1} aria-label={`${label} digit ${index+1}`} value={value[index]||''} disabled={disabled} onChange={e=>setDigit(index,e.target.value)} onKeyDown={e=>handleKey(index,e)} onFocus={e=>e.target.select()}/>)}
    </div>
  </fieldset>;
}

function CaptchaField({c,challenge,value,onChange,busy,onRefresh}) {
  return <div className="captcha-field">
    <label>{c.captchaLabel}<span className="captcha-row">
      <input type="text" inputMode="numeric" autoComplete="off" maxLength={5} pattern="[0-9]{5}" value={value} disabled={busy||!challenge} onChange={e=>onChange(e.target.value.replace(/\D/g,''))} required/>
      <b className="captcha-value" aria-label={`${c.captchaLabel}: ${challenge?.digits||''}`}>{challenge?.digits||'·····'}</b>
      {onRefresh&&<button type="button" className="secondary captcha-refresh" aria-label={c.captchaRefresh} disabled={busy} onClick={onRefresh}><RefreshCcw size={16}/></button>}
    </span></label>
  </div>;
}

function BeneficiaryAadhaar({c}) {
  const [aadhaar,setAadhaar]=useState('');
  const [code,setCode]=useState('');
  const [step,setStep]=useState('aadhaar');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [cooldown,setCooldown]=useState(0);
  const [attempts,setAttempts]=useState(0);
  const [captcha,setCaptcha]=useState(null);
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [mobile,setMobile]=useState('');
  useEffect(()=>{
    if(cooldown<=0)return;
    const timer=setTimeout(()=>setCooldown(v=>v-1),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  async function refreshCaptcha() {
    try { setCaptcha(await security('captcha_issue')); setCaptchaAnswer(''); }
    catch(e){ setError(securityError(e)); }
  }
  useEffect(()=>{ refreshCaptcha(); },[]);
  async function send(event) {
    event?.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const digits=aadhaar.replace(/\D/g,'');
      if(digits.length!==12) throw new Error(c.aadhaarInvalid);
      const { data: members } = await supabase.from('st_members').select('beneficiary_id').ilike('identity_ref', `%${digits.slice(-4)}%`).limit(1);
      if(!members?.length) throw new Error(c.aadhaarNotFound);
      const { data: ben } = await supabase.from('st_beneficiaries').select('owner_id').eq('id', members[0].beneficiary_id).single();
      if(!ben) throw new Error(c.aadhaarNotFound);
      const { data: profile } = await supabase.from('st_profiles').select('mobile').eq('id', ben.owner_id).single();
      if(!profile?.mobile) throw new Error(c.aadhaarNoMobile);
      setMobile(profile.mobile);
      await security('mobile_otp_send',{mobile:profile.mobile,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      setStep('otp');setCode('');setAttempts(0);setCooldown(60);setMessage(c.aadhaarOtpSent);
      await refreshCaptcha();
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  async function verify(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const tokens=await security('mobile_otp_verify',{mobile,code});
      await acceptSession(tokens);
    } catch(e){
      setAttempts(v=>v+1);setCode('');
      setError(securityError(e));
    }
    finally{setBusy(false);}
  }
  return <div className="bis-aadhaar">
    <p className="bis-login-hint">{c.aadhaarHint}</p>
    {step==='aadhaar'
      ? <form className="stack" onSubmit={send}>
          <label>{c.aadhaarLabel}<input type="text" inputMode="numeric" autoComplete="off" placeholder="XXXX XXXX XXXX" value={aadhaar} onChange={e=>setAadhaar(e.target.value.replace(/[^\d\s]/g,'').slice(0,14))} required/></label>
          <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
          <button className="primary" disabled={busy||!/^[\d\s]{12,14}$/.test(aadhaar.replace(/\s/g,''))||!/^\d{5}$/.test(captchaAnswer)}><IdCard size={16}/>{busy?'Sending…':c.aadhaarSendOtp}</button>
        </form>
      : <form className="stack" onSubmit={verify}>
          <p role="status">{message}</p>
          <OtpBoxes label={c.otpLabel} value={code} onChange={setCode} disabled={busy}/>
          {attempts>0&&<p className="muted" role="status">{c.otpAttemptsLeft.replace('{n}',String(Math.max(0,5-attempts)))}</p>}
          <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
          <button className="primary" disabled={busy||code.length<6}>{busy?'Verifying…':c.verifyOtp}</button>
          <div className="bis-auth-links">
            <button type="button" onClick={send} disabled={busy||cooldown>0||!/^\d{5}$/.test(captchaAnswer)}>{cooldown>0?`${c.resendOtp} (${cooldown}s)`:c.resendOtp}</button>
            <button type="button" onClick={()=>{setStep('aadhaar');setCode('');setMessage('');setError('');setAttempts(0);setCooldown(0);refreshCaptcha();}}>{c.aadhaarChange}</button>
          </div>
        </form>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}

function BeneficiaryOtp({c}) {
  const [mobile,setMobile]=useState('');
  const [code,setCode]=useState('');
  const [step,setStep]=useState('mobile');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [cooldown,setCooldown]=useState(0);
  const [attempts,setAttempts]=useState(0);
  const [captcha,setCaptcha]=useState(null);
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [useAadhaar,setUseAadhaar]=useState(false);
  useEffect(()=>{
    if(cooldown<=0)return;
    const timer=setTimeout(()=>setCooldown(v=>v-1),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  async function refreshCaptcha() {
    try { setCaptcha(await security('captcha_issue')); setCaptchaAnswer(''); }
    catch(e){ setError(securityError(e)); }
  }
  useEffect(()=>{ refreshCaptcha(); },[]);
  async function send(event) {
    event?.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      await security('mobile_otp_send',{mobile,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      setStep('otp');setCode('');setAttempts(0);setCooldown(60);setMessage(c.otpSent);
      await refreshCaptcha();
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  async function verify(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const tokens=await security('mobile_otp_verify',{mobile,code});
      await acceptSession(tokens);
    } catch(e){
      setAttempts(v=>v+1);setCode('');
      setError(securityError(e));
    }
    finally{setBusy(false);}
  }
  if(useAadhaar) return <div className="bis-otp">
    <BeneficiaryAadhaar c={c}/>
    <div className="bis-auth-links">
      <button type="button" onClick={()=>setUseAadhaar(false)}>{c.useMobileInstead}</button>
    </div>
    <details className="bis-alternative"><summary>{c.moreSignIn}</summary><AlternativeSignIn label={c.passkeySignIn}/></details>
  </div>;
  return <div className="bis-otp">
    <p className="bis-login-hint">{c.mobileHint}</p>
    {step==='mobile'
      ? <form className="stack" onSubmit={send}>
          <label>{c.mobileLabel}<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" value={mobile} onChange={e=>setMobile(e.target.value)} required/></label>
          <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
          <button className="primary" disabled={busy||!/^\d{5}$/.test(captchaAnswer)}><Smartphone size={16}/>{busy?'Sending…':c.sendOtp}</button>
        </form>
      : <form className="stack" onSubmit={verify}>
          <p role="status">{message}</p>
          <OtpBoxes label={c.otpLabel} value={code} onChange={setCode} disabled={busy}/>
          {attempts>0&&<p className="muted" role="status">{c.otpAttemptsLeft.replace('{n}',String(Math.max(0,5-attempts)))}</p>}
          <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
          <button className="primary" disabled={busy||code.length<6}>{busy?'Verifying…':c.verifyOtp}</button>
          <div className="bis-auth-links">
            <button type="button" onClick={send} disabled={busy||cooldown>0||!/^\d{5}$/.test(captchaAnswer)}>{cooldown>0?`${c.resendOtp} (${cooldown}s)`:c.resendOtp}</button>
            <button type="button" onClick={()=>{setStep('mobile');setCode('');setMessage('');setError('');setAttempts(0);setCooldown(0);refreshCaptcha();}}>{c.changeNumber}</button>
          </div>
        </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    <div className="bis-auth-links">
      <button type="button" onClick={()=>setUseAadhaar(true)}>{c.useAadhaarInstead}</button>
    </div>
    <details className="bis-alternative"><summary>{c.moreSignIn}</summary><AlternativeSignIn label={c.passkeySignIn}/></details>
  </div>;
}

function CscSignIn({c}) {
  const [identifier,setIdentifier]=useState('');
  const [step,setStep]=useState('username');
  const [password,setPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [code,setCode]=useState('');
  const [captcha,setCaptcha]=useState(null);
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [challengeTicket,setChallengeTicket]=useState('');
  const [mobile,setMobile]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  async function refreshCaptcha() {
    try { setCaptcha(await security('captcha_issue')); setCaptchaAnswer(''); }
    catch(e){ setError(securityError(e)); }
  }
  useEffect(()=>{ refreshCaptcha(); },[]);
  function reset() {
    setStep('username');setPassword('');setCode('');setMobile('');setError('');setMessage('');setCaptchaAnswer('');setChallengeTicket('');
    refreshCaptcha();
  }
  async function start(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const result=await security('csc_start',{identifier:identifier.trim()});
      setCaptcha({ticket:result.ticket,digits:result.digits});setCaptchaAnswer('');
      setStep('password');setMessage(c.cscStep1);
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  async function submitPassword(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const result=await security('csc_password',{identifier:identifier.trim(),password,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      setChallengeTicket(result.ticket||'');
      setCaptcha({ticket:result.captchaTicket,digits:result.digits});setCaptchaAnswer('');
      setMobile(result.mobile||'');setPassword('');setCode('');
      setStep('otp');setMessage(c.cscStep2);
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  async function submitOtp(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const tokens=await security('csc_otp',{ticket:challengeTicket,code,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      await acceptSession(tokens);
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  return <div className="bis-csc">
    <p className="bis-login-hint">{c.cscHint}</p>
    {step==='username'&&<form className="stack" onSubmit={start}>
      <label>{c.cscUsername}<input type="text" autoComplete="off" maxLength={48} value={identifier} onChange={e=>setIdentifier(e.target.value)} required/></label>
      <button className="primary" disabled={busy||!identifier.trim()}>{busy?'Checking…':c.cscVerifyAccount}</button>
    </form>}
    {step==='password'&&<form className="stack" onSubmit={submitPassword}>
      <p className="step-label" role="status">{c.cscStep1}</p>
      <label>{c.cscPassword}<span className="password-field"><input type={showPassword?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" className="password-toggle" aria-label={showPassword?c.hidePassword:c.showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
      <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
      <button className="primary" disabled={busy||!/^\d{5}$/.test(captchaAnswer)||!password}>{busy?'Checking…':c.cscContinue}</button>
      <button type="button" className="secondary" disabled={busy} onClick={reset}>{c.cscBack}</button>
    </form>}
    {step==='otp'&&<form className="stack" onSubmit={submitOtp}>
      <p className="step-label" role="status">{c.cscStep2}</p>
      {mobile&&<p className="muted">{c.cscOtpSentTo.replace('{mobile}',mobile)}</p>}
      <OtpBoxes label={c.otpLabel} value={code} onChange={setCode} disabled={busy}/>
      <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
      <button className="primary" disabled={busy||code.length<6||!/^\d{5}$/.test(captchaAnswer)}>{busy?'Verifying…':c.cscVerifyOtp}</button>
      <button type="button" className="secondary" disabled={busy} onClick={reset}>{c.cscBack}</button>
    </form>}
    {message&&step==='username'&&<p role="status">{message}</p>}
    {error&&<p className="error" role="alert">{error}</p>}
  </div>;
}

function OperatorLogin({c}) {
  const [tab,setTab]=useState('passkey');
  const [identifier,setIdentifier]=useState('');
  const [password,setPassword]=useState('');
  const [showPassword,setShowPassword]=useState(false);
  const [stateCode,setStateCode]=useState('MH');
  const [captcha,setCaptcha]=useState(null);
  const [captchaAnswer,setCaptchaAnswer]=useState('');
  const [challengeTicket,setChallengeTicket]=useState('');
  const [code,setCode]=useState('');
  const [mobile,setMobile]=useState('');
  const [step,setStep]=useState('credentials');
  const [busy,setBusy]=useState(false);
  const [passkeyBusy,setPasskeyBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const passkeySupported=typeof window!=='undefined'&&Boolean(window.PublicKeyCredential);
  async function refreshCaptcha() {
    try { setCaptcha(await security('captcha_issue')); setCaptchaAnswer(''); }
    catch(e){ setError(securityError(e)); }
  }
  useEffect(()=>{ if(tab==='password') refreshCaptcha(); },[tab]);
  function switchTab(next) {
    setTab(next);setError('');setMessage('');setStep('credentials');setCode('');setChallengeTicket('');setMobile('');
  }
  function reset() {
    setStep('credentials');setPassword('');setCode('');setChallengeTicket('');setMobile('');setError('');setMessage('');setCaptchaAnswer('');
    refreshCaptcha();
  }
  async function signInWithPasskey() {
    setError('');setMessage('');setPasskeyBusy(true);
    try {
      if(!window.PublicKeyCredential) throw Error(c.passkeyUnavailable);
      const {options,ticket}=await security('authenticate_options');
      const response=await startAuthentication({optionsJSON:options});
      await acceptSession(await security('authenticate_finish',{ticket,response}));
    } catch(e){ setError(securityError(e)); }
    finally{setPasskeyBusy(false);}
  }
  async function submitPassword(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const result=await security('operator_password',{identifier:identifier.trim(),password,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      if(result?.access_token){ await acceptSession(result); return; }
      setChallengeTicket(result.ticket||'');
      setCaptcha({ticket:result.captchaTicket,digits:result.digits});setCaptchaAnswer('');
      setMobile(result.mobile||'');setPassword('');setCode('');
      setStep('otp');setMessage(c.operatorOtpStep);
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  async function submitOtp(event) {
    event.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      const tokens=await security('operator_otp',{ticket:challengeTicket,code,captchaTicket:captcha?.ticket,captcha:captchaAnswer});
      await acceptSession(tokens);
    } catch(e){ setError(securityError(e)); await refreshCaptcha(); }
    finally{setBusy(false);}
  }
  return <div className="bis-operator">
    <div className="bis-auth-tabs" role="tablist" aria-label={c.operatorSignInMethod}>
      <button type="button" role="tab" aria-selected={tab==='passkey'} className={tab==='passkey'?'active':''} onClick={()=>switchTab('passkey')}><Fingerprint size={17}/><span>{c.operatorPasskeyTab}</span></button>
      <button type="button" role="tab" aria-selected={tab==='password'} className={tab==='password'?'active':''} onClick={()=>switchTab('password')}><LockKeyhole size={17}/><span>{c.operatorPasswordTab}</span></button>
    </div>
    {error&&<p className="error" role="alert">{error}</p>}
    {tab==='passkey'&&<div className="bis-passkey-callout">
      <div className="bis-passkey-icon"><Fingerprint size={28}/></div>
      <h3>{c.operatorPasskeyTitle}</h3>
      <p>{c.operatorPasskeyText}</p>
      <p className="bis-passkey-badges"><span><ShieldCheck size={14}/>{c.operatorPasskeyBadge1}</span><span aria-hidden="true">•</span><span><LockKeyhole size={14}/>{c.operatorPasskeyBadge2}</span></p>
      <button type="button" className="primary bis-passkey-button" onClick={signInWithPasskey} disabled={passkeyBusy||!passkeySupported}>{passkeyBusy?<><Loader2 size={18} className="spin"/>{c.passkeyVerifying}</>:<><Fingerprint size={18}/>{c.operatorPasskeyButton}</>}</button>
      {!passkeySupported&&<p className="muted">{c.passkeyUnavailable}</p>}
      <div className="bis-fallback"><button type="button" className="secondary" onClick={()=>switchTab('password')}>{c.operatorUsePassword}</button><p className="muted">{c.operatorFallbackNote}</p></div>
    </div>}
    {tab==='password'&&step==='credentials'&&<form className="stack" onSubmit={submitPassword}>
      <label>{c.operatorIdLabel}<input type="text" autoComplete="username" maxLength={64} placeholder={c.operatorIdPlaceholder} value={identifier} onChange={e=>setIdentifier(e.target.value)} required/><span className="field-note">{c.operatorIdHint}</span></label>
      <label>{c.operatorPasswordLabel}<span className="password-field"><input type={showPassword?'text':'password'} autoComplete="current-password" placeholder={c.operatorPasswordPlaceholder} value={password} onChange={e=>setPassword(e.target.value)} required/><button type="button" className="password-toggle" aria-label={showPassword?c.hidePassword:c.showPassword} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></span></label>
      <label>{c.operatorStateLabel}<select value={stateCode} onChange={e=>setStateCode(e.target.value)} disabled={busy}>{[['MH',c.stateMH],['UP',c.stateUP],['GJ',c.stateGJ],['DL',c.stateDL],['KA',c.stateKA],['TN',c.stateTN]].map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
      <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
      <button className="primary" disabled={busy||!identifier.trim()||!password||!/^\d{5}$/.test(captchaAnswer)}>{busy?<><Loader2 size={16} className="spin"/>{c.operatorAuthenticating}</>:c.operatorSignInButton}</button>
      <div className="bis-fallback"><button type="button" className="secondary" onClick={()=>switchTab('passkey')}>{c.operatorUsePasskey}</button><p className="muted">{c.operatorFallbackNote}</p></div>
    </form>}
    {tab==='password'&&step==='otp'&&<form className="stack" onSubmit={submitOtp}>
      <p className="step-label" role="status">{c.operatorOtpStep}</p>
      {message&&<p role="status">{message}</p>}
      {mobile&&<p className="muted">{c.cscOtpSentTo.replace('{mobile}',mobile)}</p>}
      <OtpBoxes label={c.otpLabel} value={code} onChange={setCode} disabled={busy}/>
      <CaptchaField c={c} challenge={captcha} value={captchaAnswer} onChange={setCaptchaAnswer} busy={busy} onRefresh={refreshCaptcha}/>
      <button className="primary" disabled={busy||code.length<6||!/^\d{5}$/.test(captchaAnswer)}>{busy?'Verifying…':c.cscVerifyOtp}</button>
      <button type="button" className="secondary" disabled={busy} onClick={reset}>{c.cscBack}</button>
    </form>}
  </div>;
}

export function PortalLogin({c}) {
  const [role,setRole]=useState('beneficiary');
  const [view,setView]=useState('sign_in');
  const [feedback,setFeedback]=useState('');
  const [sending,setSending]=useState(false);
  const [csc,setCsc]=useState(false);
  const callbackUrl=()=>new URL('/auth/callback', window.location.origin).href;
  const registration=view==='sign_up';
  function changeRole(next) {setRole(next);setView('sign_in');setFeedback('');setCsc(false);}
  async function resend(event) {
    event.preventDefault();
    const email=new FormData(event.currentTarget).get('email');
    setSending(true);setFeedback('');
    try {
      const {error}=await supabase.auth.resend({type:'signup',email,options:{emailRedirectTo:callbackUrl()}});
      if(error)throw error;
      setFeedback('If confirmation is pending, we sent a new link. Open it in the browser tab that requested it.');
    } catch(error){setFeedback(authError(error));}
    finally{setSending(false);}
  }
  return <section className="bis-login" id="signin" tabIndex={-1} aria-labelledby="signin-heading">
    <div className="bis-login-title"><LockKeyhole size={18}/><h2 id="signin-heading">{c.login}</h2></div>
    <div className="bis-login-body">
      <div className="bis-role" role="group" aria-label={c.loginAs}><strong>{c.loginAs}:</strong>{[['beneficiary',c.beneficiary],['operator',c.operator]].map(([key,label])=><button key={key} type="button" aria-pressed={role===key} onClick={()=>changeRole(key)}><span aria-hidden="true"/>{label}</button>)}</div>
      {role==='beneficiary'
        ? <BeneficiaryOtp c={c}/>
        : csc
          ? <><CscSignIn c={c}/><div className="bis-auth-links"><button type="button" onClick={()=>setCsc(false)}>{c.backToLogin}</button></div></>
          : <>
            <OperatorLogin c={c}/>
            <div className="bis-auth-links">
              <button type="button" onClick={()=>{setView(registration?'sign_in':'sign_up');setFeedback('');}}>{registration?c.backToLogin:c.createAccount}</button>
              {!registration&&<a href="/reset-password">{c.forgotPassword}</a>}
              {!registration&&<button type="button" onClick={()=>setCsc(true)}>{c.cscSignIn}</button>}
            </div>
            {registration&&<><p className="bis-login-hint">{c.registrationHint}</p><Auth key={`operator:${view}`} view={view} supabaseClient={supabase} appearance={appearance} theme="light" providers={[]} showLinks={false} redirectTo={callbackUrl()} localization={localization}/><details className="bis-confirmation"><summary>{c.resendPrompt}</summary><form className="stack" onSubmit={resend}><label>{c.emailLabel}<input name="email" type="email" required autoComplete="email"/></label><button className="secondary" disabled={sending}>{sending?'Sending…':c.resendLink}</button></form><p role="status">{feedback}</p></details></>}
          </>}
    </div>
  </section>;
}
