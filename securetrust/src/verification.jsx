import React, { useEffect, useRef, useState } from 'react';
import { Camera, CreditCard, Download, QrCode, ShieldCheck, ShieldAlert } from 'lucide-react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { supabase } from './integrations/supabase/client';
import { useCopy } from './lang';

function useStatuses(c) {
  return {valid_test:[c.verifyValidTitle,c.verifyValidText],invalid:[c.verifyInvalidTitle,c.verifyInvalidText],expired:[c.verifyExpiredTitle,c.verifyExpiredText],revoked:[c.verifyRevokedTitle,c.verifyRevokedText],unknown:[c.verifyUnknownTitle,c.verifyUnknownText],unavailable:[c.verifyUnavailableTitle,c.verifyUnavailableText]};
}
function tokenFrom(value) {
  const trimmed=value.trim();
  if(trimmed.startsWith('st1.'))return trimmed;
  try {const url=new URL(trimmed);return url.pathname.replace(/\/$/,'')==='/verify'?url.hash.slice(1):'';}
  catch{return '';}
}

export function Verify() {
  const c=useCopy();const statuses=useStatuses(c);
  const [input,setInput]=useState('');const [result,setResult]=useState('');const [pending,setPending]=useState(false);
  const [cameraOn,setCameraOn]=useState(false);const [cameraError,setCameraError]=useState('');
  const videoRef=useRef(null);
  async function check(value) {
    setPending(true);setResult('');
    try {const token=tokenFrom(value);if(!token){setResult('invalid');return;}const {data,error}=await supabase.rpc('st_verify_card',{token});setResult(!error&&Object.hasOwn(statuses,data)?data:'unavailable');}
    catch {setResult('unavailable');} finally {setPending(false);}
  }
  useEffect(()=>{if(location.hash.startsWith('#st1.')){const value=location.hash.slice(1,121);history.replaceState(null,'',location.pathname);setInput(value);void check(value);}},[]);
  useEffect(()=>{
    if(!cameraOn)return undefined;
    let cancelled=false;let stream;let timer;
    const preview=videoRef.current;
    const canvas=document.createElement('canvas');
    async function startCamera(){
      try{
        if(!navigator.mediaDevices?.getUserMedia)throw new Error('Camera unavailable');
        stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'}}});
        if(cancelled){stream.getTracks().forEach(t=>t.stop());return;}
        preview.srcObject=stream;await preview.play();
        if(cancelled)return;
        timer=window.setInterval(()=>{
          if(!preview.videoWidth||!preview.videoHeight)return;
          try{
            const scale=Math.min(1,1600/Math.max(preview.videoWidth,preview.videoHeight));
            canvas.width=Math.round(preview.videoWidth*scale);canvas.height=Math.round(preview.videoHeight*scale);
            const ctx=canvas.getContext('2d',{willReadFrequently:true});
            ctx.drawImage(preview,0,0,canvas.width,canvas.height);
            const {data}=ctx.getImageData(0,0,canvas.width,canvas.height);
            const scanned=jsQR(data,canvas.width,canvas.height,{inversionAttempts:'dontInvert'})?.data;
            if(scanned){setInput(scanned);setCameraOn(false);void check(scanned);}
          }catch{setCameraError(c.verifyQrCaptureError);setCameraOn(false);}
        },250);
      }catch{
        if(cancelled)return;
        setCameraError(c.verifyQrCameraError);
        setCameraOn(false);
      }
    }
    startCamera();
    return ()=>{cancelled=true;window.clearInterval(timer);stream?.getTracks().forEach(t=>t.stop());if(preview)preview.srcObject=null;};
  },[cameraOn]);
  const Icon=result==='valid_test'?ShieldCheck:ShieldAlert;
  return <main className="wrap inner-page narrow" id="main"><p className="section-label"><span/>{c.verifyTitle}</p><h1>{c.verifyTitle}</h1><section className="panel"><div className="feature-icon tint-2"><QrCode size={23}/></div><p>{c.verifyIntro}</p><p className="muted">{c.verifyNote}</p>{cameraError&&<p role="alert" className="error">{cameraError}</p>}<div className="actions"><button type="button" className="secondary" disabled={pending} onClick={()=>{if(!cameraOn){setResult('');setCameraError('');}setCameraOn(!cameraOn);}}><Camera size={16}/>{cameraOn?c.verifyQrStop:c.verifyQrScan}</button></div>{cameraOn&&<video ref={videoRef} playsInline muted aria-label={c.verifyQrTitle} className="camera-preview qr-scanner-preview"/>}<form className="stack" onSubmit={e=>{e.preventDefault();void check(input);}}><label>{c.verifyLabel}<input value={input} onChange={e=>setInput(e.target.value)} maxLength={500} required autoComplete="off" spellCheck={false} placeholder={c.verifyPlaceholder}/></label><button className="primary" disabled={pending}>{pending?c.verifyChecking:c.verifyButton}<ShieldCheck size={17}/></button></form><div role="status" aria-live="polite">{result&&<div className={`verification-result ${result==='valid_test'?'valid':''}`}><Icon size={23}/><div><strong>{statuses[result][0]}</strong><p>{statuses[result][1]}</p></div></div>}</div></section></main>;
}

export function CardTools({beneficiary,card}) {
  const c=useCopy();
  const [qr,setQR]=useState(null);const [pending,setPending]=useState(false);const [error,setError]=useState('');
  const inactive=card.revoked_at?c.cardToolsRevoked:new Date(card.expires_at)<=new Date()?c.cardToolsExpired:'';
  async function generate() {
    setPending(true);setError('');
    try{const {data,error}=await supabase.rpc('st_card_token',{card:card.id});if(error||typeof data!=='string')throw Error();const url=new URL('/verify',location.origin);url.hash=data;setQR({href:url.href,image:await QRCode.toDataURL(url.href,{width:340,margin:3,errorCorrectionLevel:'M'})});}
    catch{setError(c.cardToolsQrError);}finally{setPending(false);}
  }
  async function pdf() {
    setPending(true);setError('');
    try{const {jsPDF}=await import('jspdf');const doc=new jsPDF();doc.setTextColor('#12483c');doc.setFontSize(22);doc.text('PM-JAY SecureTrust',20,25);doc.setFontSize(14);doc.text('TEST CARD - NOT PROOF OF COVERAGE',20,37);doc.setTextColor('#202925');doc.setFontSize(11);doc.text([beneficiary.full_name,`${beneficiary.district}, ${beneficiary.state}`,beneficiary.reference,`Expires: ${new Date(card.expires_at).toISOString().slice(0,10)}`,'Independent demonstration. Not a government service.'],20,56);if(qr)doc.addImage(qr.image,'PNG',18,90,42,42);doc.save(`securetrust-test-${card.id}.pdf`);}
    catch{setError(c.cardToolsPdfError);}finally{setPending(false);}
  }
  return <div className="card-tools"><details><summary><CreditCard size={17}/> {c.cardToolsPreview}</summary><div className="test-card"><small>SECURETRUST · TEST CARD</small><strong>{beneficiary.full_name}</strong><span>{beneficiary.state} · {inactive||c.cardToolsActive}</span><span>{c.cardToolsNotProof}</span></div></details><p className="muted">{c.cardToolsIssued}</p>{!inactive&&<div className="actions"><button className="secondary" disabled={pending} onClick={generate}><QrCode size={16}/> {c.cardToolsGenerate}</button><button className="secondary" disabled={pending} onClick={pdf}><Download size={16}/> {c.cardToolsDownload}</button></div>}{qr&&!inactive&&<div className="qr"><img src={qr.image} width="170" height="170" alt={c.cardToolsQrAlt}/><a href={qr.href} target="_blank" rel="noopener noreferrer">{c.cardToolsOpenVerify}</a></div>}{error&&<p className="error" role="alert">{error}</p>}</div>;
}
