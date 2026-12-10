import React, { useEffect, useRef, useState } from 'react';
import { Auth } from '@supabase/auth-ui-react';
import { ThemeSupa } from '@supabase/auth-ui-shared';
import { LockKeyhole, Smartphone } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { AlternativeSignIn } from './account-security';
import { acceptSession, security, securityError } from './security-api';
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

function BeneficiaryOtp({c}) {
  const [mobile,setMobile]=useState('');
  const [code,setCode]=useState('');
  const [step,setStep]=useState('mobile');
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');
  const [error,setError]=useState('');
  const [cooldown,setCooldown]=useState(0);
  const [attempts,setAttempts]=useState(0);
  useEffect(()=>{
    if(cooldown<=0)return;
    const timer=setTimeout(()=>setCooldown(v=>v-1),1000);
    return ()=>clearTimeout(timer);
  },[cooldown]);
  async function send(event) {
    event?.preventDefault();setBusy(true);setError('');setMessage('');
    try {
      await security('mobile_otp_send',{mobile});
      setStep('otp');setCode('');setAttempts(0);setCooldown(60);setMessage(c.otpSent);
    } catch(e){setError(securityError(e));}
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
  return <div className="bis-otp">
    <p className="bis-login-hint">{c.mobileHint}</p>
    {step==='mobile'
      ? <form className="stack" onSubmit={send}>
          <label>{c.mobileLabel}<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" value={mobile} onChange={e=>setMobile(e.target.value)} required/></label>
          <button className="primary" disabled={busy}><Smartphone size={16}/>{busy?'Sending…':c.sendOtp}</button>
        </form>
      : <form className="stack" onSubmit={verify}>
          <p role="status">{message}</p>
          <OtpBoxes label={c.otpLabel} value={code} onChange={setCode} disabled={busy}/>
          {attempts>0&&<p className="muted" role="status">{c.otpAttemptsLeft.replace('{n}',String(Math.max(0,5-attempts)))}</p>}
          <button className="primary" disabled={busy||code.length<6}>{busy?'Verifying…':c.verifyOtp}</button>
          <div className="bis-auth-links">
            <button type="button" onClick={send} disabled={busy||cooldown>0}>{cooldown>0?`${c.resendOtp} (${cooldown}s)`:c.resendOtp}</button>
            <button type="button" onClick={()=>{setStep('mobile');setCode('');setMessage('');setError('');setAttempts(0);setCooldown(0);}}>{c.changeNumber}</button>
          </div>
        </form>}
    {error&&<p className="error" role="alert">{error}</p>}
    <details className="bis-alternative"><summary>{c.moreSignIn}</summary><AlternativeSignIn label={c.passkeySignIn}/></details>
  </div>;
}

export function PortalLogin({c}) {
  const [role,setRole]=useState('beneficiary');
  const [view,setView]=useState('sign_in');
  const [feedback,setFeedback]=useState('');
  const [sending,setSending]=useState(false);
  const callbackUrl=()=>new URL('/auth/callback', window.location.origin).href;
  const registration=view==='sign_up';
  function changeRole(next) {setRole(next);setView('sign_in');setFeedback('');}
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
        : <>
            <p className="bis-login-hint">{c.operatorHint}</p>
            <Auth key={`operator:${view}`} view={view} supabaseClient={supabase} appearance={appearance} theme="light" providers={[]} showLinks={false} redirectTo={callbackUrl()} localization={localization}/>
            <div className="bis-auth-links">
              <button type="button" onClick={()=>{setView(registration?'sign_in':'sign_up');setFeedback('');}}>{registration?c.backToLogin:c.createAccount}</button>
              {!registration&&<a href="/reset-password">{c.forgotPassword}</a>}
            </div>
            {registration&&<details className="bis-confirmation"><summary>{c.resendPrompt}</summary><form className="stack" onSubmit={resend}><label>{c.emailLabel}<input name="email" type="email" required autoComplete="email"/></label><button className="secondary" disabled={sending}>{sending?'Sending…':c.resendLink}</button></form><p role="status">{feedback}</p></details>}
          </>}
    </div>
  </section>;
}
