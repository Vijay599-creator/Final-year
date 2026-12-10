import React,{useEffect,useRef,useState} from 'react';
import { supabase } from './integrations/supabase/client';
import { security } from './security-api';

export function FaceTrial({ enabled }) {
  const video=useRef(null); const stream=useRef(null); const request=useRef(0);
  const [consent,setConsent]=useState(false); const [preview,setPreview]=useState(false); const [cameraPending,setCameraPending]=useState(false);
  const [busy,setBusy]=useState(false); const [message,setMessage]=useState(''); const [scenario,setScenario]=useState('pass'); const [history,setHistory]=useState([]);
  function stop() { request.current++; stream.current?.getTracks().forEach(track=>track.stop()); stream.current=null; if(video.current)video.current.srcObject=null; }
  async function load() {
    const {data,error}=await supabase.from('st_face_trials').select('id,outcome,tested_at').order('tested_at',{ascending:false}).limit(10);
    if(!error)setHistory(data);
  }
  useEffect(()=>{void load();return stop;},[]);
  async function start() {
    const id=++request.current;
    setPreview(true);setCameraPending(true);setMessage('');
    try {
      const current=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:640}},audio:false});
      if(request.current!==id||!video.current){current.getTracks().forEach(track=>track.stop());return;}
      stream.current=current;video.current.srcObject=current;
      await video.current.play();
    } catch {if(request.current===id){stop();setPreview(false);setMessage('Camera unavailable. Check browser permissions or run the synthetic scenario without a camera.');}}
    finally { setCameraPending(false); }
  }
  async function run(e) {
    e.preventDefault();if(!consent)return;setBusy(true);setMessage('');
    try {
      if(preview) {
        if(!stream.current||!video.current?.videoWidth)throw Error('Wait for the camera preview, then retry.');
        const canvas=document.createElement('canvas');canvas.width=64;canvas.height=48;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(video.current,0,0,64,48);
        const pixels=ctx.getImageData(0,0,64,48).data;
        let light=0;for(let i=0;i<pixels.length;i+=4)light+=.2126*pixels[i]+.7152*pixels[i+1]+.0722*pixels[i+2];
        const average=light/(pixels.length/4);pixels.fill(0);canvas.width=0;
        if(average<35||average>227)throw Error('The camera frame is too dark or too bright. Adjust the lighting and retry.');
        if(typeof window.FaceDetector==='function') {
          const faces=await new window.FaceDetector({maxDetectedFaces:2}).detect(video.current).catch(()=>null);
          if(faces&&faces.length!==1)throw Error('The local camera check expects one face in the frame.');
        }
      }
      stop();setPreview(false);
      const trial=await security('face_run',{consent:'no-upload-v1',scenario});
      setMessage(trial.outcome==='synthetic_pass'?'Synthetic pass recorded. This is not an identity or liveness decision.':'Synthetic failure recorded. Change the scenario to try the other test path.');
      await load();
    } catch(error){setMessage(error.message);}finally{setBusy(false);}
  }
  return <section className="panel"><h2>Face verification test</h2><p className="muted">Synthetic provider only. Optional camera frames stay on this device and are not retained. The selected test scenario—not your face—determines the result. No liveness, biometric matching or official identity check is performed.</p>{enabled?<form className="stack" onSubmit={run}><label className="consent-check"><input type="checkbox" checked={consent} disabled={busy} onChange={e=>{setConsent(e.target.checked);if(!e.target.checked){stop();setPreview(false);}}}/> I consent to a test result being saved with my account. Camera use is optional.</label>{preview&&<video className="camera-preview" ref={video} muted playsInline aria-label="Local camera preview"/>}<div className="actions">{!preview?<button className="secondary" type="button" disabled={!consent||busy||cameraPending} onClick={start}>Enable optional camera</button>:<button className="secondary" type="button" disabled={busy} onClick={()=>{stop();setPreview(false);}}>Stop camera</button>}</div><label>Test scenario<select value={scenario} onChange={e=>setScenario(e.target.value)}><option value="pass">Synthetic pass</option><option value="fail">Synthetic failure</option></select></label><button className="primary" disabled={!consent||busy||cameraPending}>Run synthetic test</button></form>:<p>The synthetic provider is disabled for this environment.</p>}<p role="status">{message}</p>{history.length>0&&<><h3>Recent test results</h3><ul>{history.map(trial=><li key={trial.id}>{trial.outcome==='synthetic_pass'?'Synthetic pass':'Synthetic failure'} · {new Date(trial.tested_at).toLocaleString()}</li>)}</ul><button className="secondary" disabled={busy} onClick={async()=>{setBusy(true);try{await security('face_clear');setHistory([]);setMessage('Test results deleted. A minimal deletion audit event remains.');}catch(error){setMessage(error.message);}finally{setBusy(false);}}}>Delete my test results</button></>}</section>;
}
