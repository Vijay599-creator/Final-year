import React, { useState } from 'react';
import { Auth } from '@supabase/auth-ui-react';
import { ThemeSupa } from '@supabase/auth-ui-shared';
import { LockKeyhole } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { AlternativeSignIn } from './account-security';
import { authError } from './session';

const appearance={theme:ThemeSupa,style:{message:{overflowWrap:'anywhere'}},variables:{default:{colors:{brand:'#194b80',brandAccent:'#10385f',inputBorder:'#cdd5df',inputBorderFocus:'#21578e',inputText:'#1c2c42',messageText:'#273b51'},radii:{borderRadiusButton:'4px',inputBorderRadius:'4px'},space:{buttonPadding:'10px 14px',inputPadding:'10px 12px'}}}};
const localization={variables:{sign_up:{confirmation_text:'Check your inbox for the confirmation link, then return here and sign in.'}}};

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
      <p className="bis-login-hint">{role==='operator'?c.operatorHint:registration?c.registrationHint:c.emailHint}</p>
      <Auth key={`${role}:${view}`} view={view} supabaseClient={supabase} appearance={appearance} theme="light" providers={[]} showLinks={false} redirectTo={callbackUrl()} localization={localization}/>
      <div className="bis-auth-links">
        {role==='beneficiary'&&<button type="button" onClick={()=>{setView(registration?'sign_in':'sign_up');setFeedback('');}}>{registration?c.backToLogin:c.createAccount}</button>}
        {!registration&&<a href="/reset-password">{c.forgotPassword}</a>}
      </div>
      {role==='beneficiary'&&registration&&<details className="bis-confirmation"><summary>{c.resendPrompt}</summary><form className="stack" onSubmit={resend}><label>{c.emailLabel}<input name="email" type="email" required autoComplete="email"/></label><button className="secondary" disabled={sending}>{sending?'Sending…':c.resendLink}</button></form><p role="status">{feedback}</p></details>}
      {role==='beneficiary'&&!registration&&<details className="bis-alternative"><summary>{c.moreSignIn}</summary><AlternativeSignIn/></details>}
    </div>
  </section>;
}
