import React, { useEffect, useState } from 'react';
import { CreditCard, Download, QrCode, ShieldCheck, ShieldAlert } from 'lucide-react';
import QRCode from 'qrcode';
import { supabase } from './integrations/supabase/client';

const statuses={valid_test:['Valid test record','This test card is active. It does not establish coverage or identity.'],invalid:['Invalid QR','This code is malformed or its signature could not be verified.'],expired:['Expired QR','The validity window for this test card has ended.'],revoked:['Revoked card','The issuing portal has revoked this test card.'],unknown:['Unknown record','The signed code could not be matched to a card.'],unavailable:['Verification service unavailable','Please try again later. No result was recorded.']};
function tokenFrom(value) {
  const trimmed=value.trim();
  if(trimmed.startsWith('st1.'))return trimmed;
  try {const url=new URL(trimmed);return url.pathname.replace(/\/$/,'')==='/verify'?url.hash.slice(1):'';}
  catch{return '';}
}

export function Verify() {
  const [input,setInput]=useState('');const [result,setResult]=useState('');const [pending,setPending]=useState(false);
  async function check(value) {
    setPending(true);setResult('');
    try {const token=tokenFrom(value);if(!token){setResult('invalid');return;}const {data,error}=await supabase.rpc('st_verify_card',{token});setResult(!error&&Object.hasOwn(statuses,data)?data:'unavailable');}
    catch {setResult('unavailable');} finally {setPending(false);}
  }
  useEffect(()=>{if(location.hash.startsWith('#st1.')){const value=location.hash.slice(1,121);history.replaceState(null,'',location.pathname);setInput(value);void check(value);}},[]);
  const Icon=result==='valid_test'?ShieldCheck:ShieldAlert;
  return <main className="wrap inner-page narrow" id="main"><p className="section-label"><span/>PUBLIC VERIFICATION</p><h1>Verify a card QR code</h1><section className="panel"><div className="feature-icon tint-2"><QrCode size={23}/></div><p>Scan a SecureTrust QR code with your device camera app, or paste the verification link or code below.</p><p className="muted">This checks SecureTrust test cards only. It never displays beneficiary information.</p><form className="stack" onSubmit={e=>{e.preventDefault();void check(input);}}><label>Verification code or link<input value={input} onChange={e=>setInput(e.target.value)} maxLength={500} required autoComplete="off" spellCheck={false} placeholder="Paste a link or an st1. code"/></label><button className="primary" disabled={pending}>{pending?'Checking…':'Verify card'}<ShieldCheck size={17}/></button></form><div role="status" aria-live="polite">{result&&<div className={`verification-result ${result==='valid_test'?'valid':''}`}><Icon size={23}/><div><strong>{statuses[result][0]}</strong><p>{statuses[result][1]}</p></div></div>}</div></section></main>;
}

export function CardTools({beneficiary,card}) {
  const [qr,setQR]=useState(null);const [pending,setPending]=useState(false);const [error,setError]=useState('');
  const inactive=card.revoked_at?'Revoked':new Date(card.expires_at)<=new Date()?'Expired':'';
  async function generate() {
    setPending(true);setError('');
    try{const {data,error}=await supabase.rpc('st_card_token',{card:card.id});if(error||typeof data!=='string')throw Error();const url=new URL('/verify',location.origin);url.hash=data;setQR({href:url.href,image:await QRCode.toDataURL(url.href,{width:340,margin:3,errorCorrectionLevel:'M'})});}
    catch{setError('Unable to generate a QR code. Check the card status and try again.');}finally{setPending(false);}
  }
  async function pdf() {
    setPending(true);setError('');
    try{const {jsPDF}=await import('jspdf');const doc=new jsPDF();doc.setTextColor('#12483c');doc.setFontSize(22);doc.text('PM-JAY SecureTrust',20,25);doc.setFontSize(14);doc.text('TEST CARD - NOT PROOF OF COVERAGE',20,37);doc.setTextColor('#202925');doc.setFontSize(11);doc.text([beneficiary.full_name,`${beneficiary.district}, ${beneficiary.state}`,beneficiary.reference,`Expires: ${new Date(card.expires_at).toISOString().slice(0,10)}`,'Independent demonstration. Not a government service.'],20,56);if(qr)doc.addImage(qr.image,'PNG',18,90,42,42);doc.save(`securetrust-test-${card.id}.pdf`);}
    catch{setError('Unable to download the PDF. Please try again.');}finally{setPending(false);}
  }
  return <div className="card-tools"><details><summary><CreditCard size={17}/> Preview test card</summary><div className="test-card"><small>SECURETRUST · TEST CARD</small><strong>{beneficiary.full_name}</strong><span>{beneficiary.state} · {inactive||'Active'}</span><span>Not proof of coverage or identity.</span></div></details><p className="muted">Issued digitally · Physical delivery not applicable</p>{!inactive&&<div className="actions"><button className="secondary" disabled={pending} onClick={generate}><QrCode size={16}/> Generate QR</button><button className="secondary" disabled={pending} onClick={pdf}><Download size={16}/> Download PDF</button></div>}{qr&&!inactive&&<div className="qr"><img src={qr.image} width="170" height="170" alt="Signed test card verification QR code"/><a href={qr.href} target="_blank" rel="noopener noreferrer">Open public verification</a></div>}{error&&<p className="error" role="alert">{error}</p>}</div>;
}
