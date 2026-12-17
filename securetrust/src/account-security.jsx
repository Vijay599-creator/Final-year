import React,{useEffect,useState} from 'react';
import { startAuthentication,startRegistration } from '@simplewebauthn/browser';
import { acceptSession,security,securityError } from './security-api';
import { FaceTrial } from './face-trial';

export function AlternativeSignIn({label='Sign in with a passkey',primary=false,waitingLabel='Waiting for passkey…',recoveryLabel='Recover with shares'}) {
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
  return <div className="alternative-signin"><button className={primary?"primary bis-passkey-button":"secondary"} type="button" onClick={signIn} disabled={busy}>{busy?waitingLabel:label}</button><a href="/recover">{recoveryLabel}</a>{message&&<p className="error" role="alert">{message}</p>}</div>;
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
  const [config,setConfig]=useState(null); const [password,setPassword]=useState('');const [otp,setOtp]=useState('');const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [notice,setNotice]=useState(''); const [shares,setShares]=useState([]);
  const [newMobile,setNewMobile]=useState('');const [bindCode,setBindCode]=useState('');const [bindSent,setBindSent]=useState(false);
  const [aadhaarNumber,setAadhaarNumber]=useState('');const [aadhaarCode,setAadhaarCode]=useState('');const [aadhaarSent,setAadhaarSent]=useState(false);
  const update=async()=>setConfig(await security('status'));
  useEffect(()=>{let active=true;security('status').then(data=>{if(active)setConfig(data);}).catch(e=>{if(active)setError(e.message);});return()=>{active=false;};},[]);
  const linkedMobile=config?.mobile?`+91 ${config.mobile.slice(2)}`:'';
  async function sendOtp(mobile) {
    setBusy(true);setError('');setNotice('');
    try{await security('mobile_bind_send',{mobile});setNotice('Code sent to the mobile number.');}
    catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  async function perform(task) {
    setBusy(true);setError('');setNotice('');
    try {
      const proof=password?{password}:{mobile:config?.mobile,code:otp};
      if(!password&&!otp)throw Error('Enter your current password or a mobile OTP before changing sign-in methods.');
      await task(proof);setPassword('');setOtp('');await update();
    } catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  async function bindMobile(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try{await security('mobile_bind',{mobile:newMobile,code:bindCode});setBindCode('');setBindSent(false);setNotice('Mobile number linked. You can now sign in with OTP.');await update();}
    catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  async function unbindMobile() {
    if(!confirm('Unlink this mobile number? OTP sign-in will stop working until you link a number again.'))return;
    setBusy(true);setError('');setNotice('');
    try{await security('mobile_unbind',{mobile:config.mobile,code:otp});setOtp('');setNotice('Mobile number unlinked.');await update();}
    catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  async function sendAadhaarOtp() {
    setBusy(true);setError('');setNotice('');
    try{await security('aadhaar_link_send',{});setAadhaarSent(true);setNotice('Code sent to your linked mobile number.');}
    catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  async function linkAadhaar(event) {
    event.preventDefault();setBusy(true);setError('');setNotice('');
    try{await security('aadhaar_link',{aadhaar:aadhaarNumber.replace(/\D/g,''),code:aadhaarCode});setAadhaarNumber('');setAadhaarCode('');setAadhaarSent(false);setNotice('Aadhaar number linked. You can now sign in with Aadhaar + OTP.');await update();}
    catch(e){setError(securityError(e));}finally{setBusy(false);}
  }
  const kit=config?.kit;
  const kitState=!kit?'No kit configured':kit.revoked_at?'Revoked':kit.consumed_at?'Used':kit.attempts>=5?'Locked':new Date(kit.expires_at)<=new Date()?'Expired':'Active';
  return <div className="stack">
    <section className="panel">
      <h2>Account security</h2>
      <p>Your current account: {email}</p>
      <p>Mobile sign-in: {linkedMobile||'Not linked'}</p>
      {role!=='beneficiary'&&<a className="secondary" href="/reset-password">Change password</a>}
    </section>
    <>
      <section className="panel">
        <h2>Mobile number</h2>
        {config?.mobile
          ? <><p className="muted">Linked: {linkedMobile}. Enter a code sent to this number to unlink it.</p><button className="secondary" disabled={busy||!otp} onClick={unbindMobile}>Unlink mobile number</button></>
          : <p className="muted">Link your mobile number to sign in with a one-time code (OTP), like the BIS beneficiary portal.</p>}
        <form className="stack" onSubmit={bindMobile}>
          <label>Mobile number<input type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 98765 43210" value={newMobile} onChange={e=>setNewMobile(e.target.value)} required/></label>
          {bindSent&&<label>One-time code<input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={bindCode} onChange={e=>setBindCode(e.target.value.replace(/\D/g,''))} required/></label>}
          <div className="actions">
            {bindSent
              ? <button className="primary" disabled={busy}>Link mobile number</button>
              : <button type="button" className="secondary" disabled={busy||!newMobile} onClick={async()=>{await sendOtp(newMobile);setBindSent(true);}}>Send OTP</button>}
            {bindSent&&<button type="button" className="secondary" disabled={busy} onClick={async()=>{await sendOtp(newMobile);}}>Resend OTP</button>}
          </div>
        </form>
      </section>
      {role==='beneficiary'&&<section className="panel">
        <h2>Aadhaar number</h2>
        {config?.aadhaarLinked
          ? <p className="muted">An Aadhaar number is linked to this account. You can sign in with Aadhaar + OTP. For privacy we never display the number.</p>
          : <>
              <p className="muted">Link your Aadhaar number to sign in with Aadhaar + OTP. We store only a secure hash — never your Aadhaar number itself. A code is sent to your linked mobile number to confirm.</p>
              <form className="stack" onSubmit={linkAadhaar}>
                <label>Aadhaar number<input type="text" inputMode="numeric" autoComplete="off" maxLength={14} placeholder="XXXX XXXX XXXX" value={aadhaarNumber} onChange={e=>setAadhaarNumber(e.target.value.replace(/[^\d\s]/g,'').slice(0,14))} required/></label>
                {aadhaarSent&&<label>One-time code<input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={aadhaarCode} onChange={e=>setAadhaarCode(e.target.value.replace(/\D/g,''))} required/></label>}
                <div className="actions">
                  {aadhaarSent
                    ? <button className="primary" disabled={busy}>Link Aadhaar number</button>
                    : <button type="button" className="secondary" disabled={busy||!config?.mobile||!/^\d{12}$/.test(aadhaarNumber.replace(/\D/g,''))} onClick={sendAadhaarOtp}>Send OTP to linked mobile</button>}
                  {aadhaarSent&&<button type="button" className="secondary" disabled={busy} onClick={sendAadhaarOtp}>Resend OTP</button>}
                </div>
              </form>
            </>}
      </section>}
      <section className="panel">
        <h2>Manage sign-in methods</h2>
        <p>Confirm with your password or a mobile OTP to add or revoke devices and create or revoke a recovery kit.</p>
        <div className="stack">
          <label>Current password<input type="password" autoComplete="current-password" maxLength={256} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy}/></label>
          {config?.mobile&&<>
            <label>Mobile OTP<input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]{6}" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,''))} disabled={busy}/></label>
            <button type="button" className="secondary" disabled={busy} onClick={()=>sendOtp(config.mobile)}>Send OTP to {linkedMobile}</button>
          </>}
        </div>
        {notice&&<p role="status">{notice}</p>}
      </section>
      <div className="detail-grid">
        <section className="panel">
          <h2>Passkeys</h2>
          <p className="muted">Your device verifies you locally. SecureTrust receives a cryptographic proof, not your fingerprint or face.</p>
          <form className="stack" onSubmit={e=>{e.preventDefault();const label=new FormData(e.currentTarget).get('label');void perform(async proof=>{if(!window.PublicKeyCredential)throw Error('Passkeys need a compatible browser and a secure origin.');const {options,ticket}=await security('register_options',proof);const response=await startRegistration({optionsJSON:options});await security('register_finish',{ticket,label,response});setNotice('Passkey registered.');});}}>
            <label>Device name<input name="label" placeholder="e.g. My phone" maxLength={50} required/></label>
            <button className="primary" disabled={busy||!config}>Add passkey</button>
          </form>
          {config?.keys.map(key=><div className="record" key={key.id}><div><strong>{key.label}</strong><small>{key.used_at?`Last used ${new Date(key.used_at).toLocaleDateString()}`:'Not used yet'}</small></div><button className="secondary" aria-label={`Revoke ${key.label}`} disabled={busy} onClick={()=>{if(confirm('Revoke this passkey?'))void perform(async proof=>{await security('passkey_revoke',{...proof,id:key.id});setNotice('Passkey revoked.');});}}>Revoke</button></div>)}
        </section>
        <section className="panel">
          <h2>Recovery kit</h2>
          <p className="pill">{kitState}</p>
          <p className="muted">A kit expires after 30 days. Store each share separately, such as in separate encrypted vaults. Anyone with the threshold number can access your account.</p>
          <form className="stack" onSubmit={e=>{e.preventDefault();if(kitState==='Active'&&!confirm('Replace this kit and invalidate its shares?'))return;const fields=new FormData(e.currentTarget);void perform(async proof=>{const data=await security('recovery_create',{...proof,threshold:Number(fields.get('threshold')),count:Number(fields.get('count'))});setShares(data.shares);setNotice('Recovery kit created. Save the shares now; they cannot be displayed again.');});}}>
            <label>Shares required<input type="number" name="threshold" min="2" max="8" defaultValue="2" required/></label>
            <label>Total shares<input type="number" name="count" min="2" max="8" defaultValue="3" required/></label>
            <button className="primary" disabled={busy||!config}>Create recovery kit</button>
          </form>
          {kitState==='Active'&&<button className="secondary" disabled={busy} onClick={()=>{if(confirm('Revoke the active kit and invalidate its shares?'))void perform(async proof=>{await security('recovery_revoke',proof);setShares([]);setNotice('Recovery kit revoked.');});}}>Revoke recovery kit</button>}
          {shares.length>0&&<div className="recovery-shares"><p>Save each share separately. Do not send these to support.</p><ol>{shares.map(share=><li key={share}><code>{share}</code></li>)}</ol><button className="secondary" onClick={()=>setShares([])}>Hide shares permanently</button></div>}
        </section>
      </div>
    </>
    {error&&<p className="error" role="alert">{error}</p>}
    <FaceTrial enabled={Boolean(config?.synthetic)}/>
  </div>;
}
