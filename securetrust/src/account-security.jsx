import React,{useEffect,useState} from 'react';
import { startAuthentication,startRegistration } from '@simplewebauthn/browser';
import { acceptSession,security,securityError } from './security-api';
import { FaceTrial } from './face-trial';

export function AlternativeSignIn() {
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  async function signIn() {
    setBusy(true);setMessage('');
    try {
      if(!window.PublicKeyCredential)throw Error('Passkeys need a compatible browser and a secure origin.');
      const {options,ticket}=await security('authenticate_options');
      const response=await startAuthentication({optionsJSON:options});
      await acceptSession(await security('authenticate_finish',{ticket,response}));
    } catch(error){setMessage(securityError(error));}finally{setBusy(false);}
  }
  return <div className="alternative-signin"><button className="secondary" type="button" onClick={signIn} disabled={busy}>{busy?'Waiting for passkey…':'Sign in with a passkey'}</button><a href="/recover">Recover with shares</a>{message&&<p className="error" role="alert">{message}</p>}</div>;
}

export function RecoverWithShares({session,setRecovering}) {
  const [shares,setShares]=useState('');const [busy,setBusy]=useState(false);const [message,setMessage]=useState('');
  async function recover(event) {
    event.preventDefault();setBusy(true);setMessage('');
    try {
      const sessionTokens=await security('recovery_finish',{shares:shares.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)});
      setShares('');setRecovering(true);
      try{await acceptSession(sessionTokens);}catch(error){setRecovering(false);throw error;}
    } catch(error){setMessage(securityError(error));}finally{setBusy(false);}
  }
  return <main className="wrap inner-page narrow" id="main"><p className="section-label"><span/>ACCOUNT RECOVERY</p><h1>Recover with shares</h1><section className="panel">{session?<p>Sign out before recovering a different account.</p>:<><p>Paste enough distinct shares from the same kit, one per line. A successful recovery consumes the kit; your existing password does not need to be entered.</p><form className="stack" onSubmit={recover}><label>Recovery shares<textarea required value={shares} onChange={e=>setShares(e.target.value)} maxLength={1000} spellCheck={false} autoComplete="off"/></label><button className="primary" disabled={busy}>{busy?'Checking shares…':'Recover account'}</button></form></>}{message&&<p className="error" role="alert">{message}</p>}<p><a href="/#signin">Back to sign-in</a></p></section></main>;
}

export function AccountSecurity({email,role}) {
  const [config,setConfig]=useState(null); const [password,setPassword]=useState('');const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [notice,setNotice]=useState(''); const [shares,setShares]=useState([]);
  const update=async()=>setConfig(await security('status'));
  useEffect(()=>{let active=true;security('status').then(data=>{if(active)setConfig(data);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  async function perform(task) {
    setBusy(true);setError('');setNotice('');
    try {
      if(!password)throw Error('Enter your current password before changing sign-in methods.');
      await task(password);setPassword('');await update();
    } catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  const kit=config?.kit;
  const kitState=!kit?'No kit configured':kit.revoked_at?'Revoked':kit.consumed_at?'Used':kit.attempts>=5?'Locked':new Date(kit.expires_at)<=new Date()?'Expired':'Active';
  return <div className="stack"><section className="panel"><h2>Account security</h2><p>Your current account: {email}</p><a className="secondary" href="/reset-password">Change password</a>{role!=='beneficiary'&&<p className="muted">Passkeys and share-based sign-in are restricted to beneficiary accounts and cannot bypass staff or enrolled MFA requirements.</p>}</section>{role==='beneficiary'&&<><section className="panel"><h2>Manage sign-in methods</h2><p>Confirm your password to add or revoke devices and create or revoke a recovery kit.</p><div className="stack"><label>Current password<input type="password" autoComplete="current-password" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label></div>{notice&&<p role="status">{notice}</p>}</section><div className="detail-grid"><section className="panel"><h2>Passkeys</h2><p className="muted">Your device verifies you locally. SecureTrust receives a cryptographic proof, not your fingerprint or face.</p><form className="stack" onSubmit={e=>{e.preventDefault();const label=new FormData(e.currentTarget).get('label');void perform(async current=>{if(!window.PublicKeyCredential)throw Error('Passkeys need a compatible browser and a secure origin.');const {options,ticket}=await security('register_options',{password:current});const response=await startRegistration({optionsJSON:options});await security('register_finish',{ticket,label,response});setNotice('Passkey registered.');});}}><label>Device name<input name="label" placeholder="e.g. My phone" maxLength={50} required/></label><button className="primary" disabled={busy||!config}>Add passkey</button></form>{config?.keys.map(key=><div className="record" key={key.id}><div><strong>{key.label}</strong><small>{key.used_at?`Last used ${new Date(key.used_at).toLocaleDateString()}`:'Not used yet'}</small></div><button className="secondary" aria-label={`Revoke ${key.label}`} disabled={busy} onClick={()=>{if(confirm('Revoke this passkey?'))void perform(async current=>{await security('passkey_revoke',{password:current,id:key.id});setNotice('Passkey revoked.');});}}>Revoke</button></div>)}</section><section className="panel"><h2>Recovery kit</h2><p className="pill">{kitState}</p><p className="muted">A kit expires after 30 days. Store each share separately, such as in separate encrypted vaults. Anyone with the threshold number can access your account.</p><form className="stack" onSubmit={e=>{e.preventDefault();if(kitState==='Active'&&!confirm('Replace this kit and invalidate its shares?'))return;const fields=new FormData(e.currentTarget);void perform(async current=>{const data=await security('recovery_create',{password:current,threshold:Number(fields.get('threshold')),count:Number(fields.get('count'))});setShares(data.shares);setNotice('Recovery kit created. Save the shares now; they cannot be displayed again.');});}}><label>Shares required<input type="number" name="threshold" min="2" max="8" defaultValue="2" required/></label><label>Total shares<input type="number" name="count" min="2" max="8" defaultValue="3" required/></label><button className="primary" disabled={busy||!config}>Create recovery kit</button></form>{kitState==='Active'&&<button className="secondary" disabled={busy} onClick={()=>{if(confirm('Revoke the active kit and invalidate its shares?'))void perform(async current=>{await security('recovery_revoke',{password:current});setShares([]);setNotice('Recovery kit revoked.');});}}>Revoke recovery kit</button>}{shares.length>0&&<div className="recovery-shares"><p>Save each share separately. Do not send these to support.</p><ol>{shares.map(share=><li key={share}><code>{share}</code></li>)}</ol><button className="secondary" onClick={()=>setShares([])}>Hide shares permanently</button></div>}</section></div></>}{error&&<p className="error" role="alert">{error}</p>}<FaceTrial enabled={Boolean(config?.synthetic)}/></div>;
}
