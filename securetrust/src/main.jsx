import React, { useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { createRoot } from 'react-dom/client';
import { Header, Landing, Help, Footer } from './portal';
import { supabase } from './integrations/supabase/client';
import { authError, SessionContextProvider, useSession } from './session';
import { Workspace } from './workspace';
import { Verify } from './verification';
import { DemoCardStatus, SharedCard } from './bis-workflows';
import { RecoverWithShares } from './account-security';
import { EligibilityCheck } from './eligibility';
import { ClaimsStatus } from './claims';
import { ClaimSubmit } from './claim-submit';
import { Grievance } from './grievance';
import { GrievanceTrack } from './grievance-track';
import { AbhaLink } from './abha';
import { AbhaCreate } from './abha-create';
import { Enroll } from './enroll';
import { LangProvider } from './lang';
import './styles.css';
import './security.css';
import './vault.css';

function ResetPassword() {
  const {session,recovering}=useSession();
  const [message,setMessage]=useState('');
  const [pending,setPending]=useState(false);
  const [role,setRole]=useState(null);
  useEffect(()=>{
    if(!session){setRole(null);return;}
    let active=true;
    supabase.from('st_profiles').select('role').eq('id',session.user.id).maybeSingle().then(({data})=>{if(active)setRole(data?.role||null);});
    return ()=>{active=false;};
  },[session]);
  if(session&&role==='beneficiary'&&!recovering) return <main className="wrap inner-page narrow" id="main"><div className="panel"><h1>Password sign-in is not used for beneficiaries</h1><p>Beneficiaries sign in with a mobile OTP or a passkey. Manage your mobile number and passkeys in Account security.</p><p><a href="/">Back to the portal</a></p></div></main>;
  async function submit(event) {
    event.preventDefault();
    const fields=new FormData(event.currentTarget);
    setPending(true);setMessage('');
    try {
      if(session&&!recovering) {
        const {error}=await supabase.auth.signInWithPassword({email:session.user.email,password:fields.get('current')});
        if(error)throw error;
      }
      const {error}=session?await supabase.auth.updateUser({password:fields.get('password')}):await supabase.auth.resetPasswordForEmail(fields.get('email'),{redirectTo:new URL('/reset-password',location.origin).href});
      if(session&&error)throw error;
      if(session){await supabase.auth.signOut();location.replace('/#signin');}
      else setMessage('If the account exists, a reset link will arrive by email. Open it in this same browser tab for PKCE verification.');
    } catch(error) { setMessage(authError(error)); }
    finally { setPending(false); }
  }
  return <main className="wrap inner-page narrow" id="main"><div className="panel"><h1>{session?'Set a new password':'Reset your password'}</h1><form className="stack" onSubmit={submit}>{session?<>{!recovering&&<label>Current password<input type="password" autoComplete="current-password" name="current" required/></label>}<label>New password<input type="password" autoComplete="new-password" name="password" required minLength={10}/></label></>:<label>Email address<input type="email" name="email" autoComplete="email" required/></label>}<button className="primary" disabled={pending}>{pending?'Please wait…':session?'Save password':'Send reset link'}</button><p role="status">{message}</p></form></div></main>;
}

function usePath() {
  const [path,setPath]=useState(location.pathname);
  useEffect(()=>{
    const update=()=>setPath(location.pathname);
    function follow(event) {
      if(event.defaultPrevented||event.button!==0||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey) return;
      const anchor=event.target.closest?.('a[href]');
      if(!anchor||anchor.target||anchor.hasAttribute('download'))return;
      const destination=new URL(anchor.href);
      if(destination.origin!==location.origin||destination.pathname===location.pathname) return;
      event.preventDefault();
      history.pushState(null,'',destination.href);update();
      requestAnimationFrame(()=>{const target=document.getElementById(destination.hash.slice(1));if(target)target.scrollIntoView();else window.scrollTo(0,0);});
    }
    document.addEventListener('click',follow);
    window.addEventListener('popstate',update);
    return ()=>{document.removeEventListener('click',follow);window.removeEventListener('popstate',update);};
  },[]);
  return path.replace(/\/$/,'')||'/';
}

function App() {
  const [lang,setLang]=useState('en');const [large,setLarge]=useState(false);
  const {session,recovering,setRecovering}=useSession();
  const path=usePath();
  useEffect(()=>{document.documentElement.lang=lang;document.documentElement.classList.toggle('large-text',large);},[lang,large]);
  const badCallback=path==='/auth/callback'&&session===null;
  return <LangProvider lang={lang}><Header {...{lang,setLang,large,setLarge}} signedIn={!!session}/>{path==='/verify'?<Verify/>:path==='/shared-card'?<SharedCard/>:path==='/demo-card'?<DemoCardStatus/>:session&&path==='/eligibility'?<EligibilityCheck/>:session&&path==='/claims'?<ClaimsStatus/>:session&&path==='/claim-submit'?<ClaimSubmit/>:session&&path==='/grievance'?<Grievance/>:session&&path==='/grievance-track'?<GrievanceTrack/>:session&&path==='/abha'?<AbhaLink/>:session&&path==='/abha-create'?<AbhaCreate/>:session&&path==='/enroll'?<Enroll/>:path==='/help'?<Help/>:session===undefined?<main id="main" className="wrap inner-page" aria-busy="true">Loading portal…</main>:recovering&&session||path==='/reset-password'?<ResetPassword/>:path==='/recover'?<RecoverWithShares {...{session,setRecovering}}/>:session?<Workspace key={session.user.id} session={session}/>:<>{badCallback&&<p role="alert" className="wrap callback-error">This sign-in link could not be completed. Request a fresh link and use the browser tab that started the request.</p>}<Landing lang={lang}/></>}<Footer/></LangProvider>;
}

createRoot(document.getElementById('root')).render(
  <SessionContextProvider>
    <App />
    <Analytics />
  </SessionContextProvider>
);
