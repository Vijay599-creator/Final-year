import React, { useState } from 'react';
import { ArrowRight, Accessibility, Languages, Menu, X, HeartPulse, ShieldCheck, ChevronRight, CircleHelp, Megaphone, CreditCard, QrCode, Search } from 'lucide-react';
import { supabase } from './integrations/supabase/client';
import { copy } from './copy';
import { PortalLogin } from './portal-login';
import './portal.css';

export function Brand() {
  return <a className="brand" href="/" aria-label="PM-JAY SecureTrust home"><span className="brand-mark"><HeartPulse size={25}/></span><span><strong>PM-JAY <b>SecureTrust</b></strong><small>BENEFICIARY SERVICES</small></span></a>;
}

export function Header({ lang, setLang, large, setLarge, signedIn }) {
  const [open,setOpen]=useState(false);
  const [error,setError]=useState('');
  const c=copy[lang];
  async function signOut() {
    const {error}=await supabase.auth.signOut({scope:'local'});
    if(error){setError('Unable to sign out. Please retry.');return;}
    if(location.pathname!=='/')location.assign('/');
  }
  return <><a className="skip" href="#main">Skip to content</a><header className="header bis-header"><div className="wrap header-inner"><Brand/><div className="bis-header-controls"><span className="bis-demo"><ShieldCheck size={14}/>{c.utility}</span><button type="button" aria-label="Accessibility: larger text" title="Accessibility" onClick={()=>setLarge(!large)} aria-pressed={large}><Accessibility size={16}/>{large?'A−':'A+'}</button><button type="button" onClick={()=>setLang(lang==='en'?'hi':'en')}><Languages size={16}/>{c.lang}</button></div></div><div className="bis-menu"><div className="wrap bis-menu-inner"><button type="button" className="menu-toggle icon-button" aria-expanded={open} aria-controls="primary-nav" aria-label={open?'Close menu':'Open menu'} onClick={()=>setOpen(!open)}>{open?<X size={20}/>:<Menu size={20}/>}</button><nav id="primary-nav" aria-label="Main navigation" className={open?'nav nav-open':'nav'}>{[['/',c.nav[0]],['/help#how',c.nav[1]],['/verify',c.nav[2]],['/help',c.nav[3]]].map(([href,label],i)=><a key={href} href={href} className={i!==1&&location.pathname===href?'current':''} onClick={()=>setOpen(false)}>{label}</a>)}</nav>{signedIn?<button className="bis-menu-action" onClick={signOut}>Sign out</button>:<a className="bis-menu-action" href="/#signin">{c.login}<ArrowRight size={15}/></a>}</div></div>{error&&<p className="wrap error" role="alert">{error}</p>}</header></>;
}

export function Landing({lang}) {
  const c=copy[lang];
  const icons=[Search,CreditCard,QrCode];
  return <main id="main" className="bis-landing"><div className="bis-notice"><div className="wrap"><Megaphone size={16}/><p>{c.notice}</p><a href="/help#notices">{c.learnMore}<ChevronRight size={15}/></a></div></div><div className="wrap bis-main-grid"><section className="bis-banner" aria-labelledby="banner-title"><div className="bis-banner-copy"><span>{c.eyebrow}</span><h1 id="banner-title">{c.portalTitle}</h1><p>{c.description}</p><a href="/help#how">{c.nav[1]} <ArrowRight size={15}/></a></div></section><PortalLogin c={c}/></div><nav aria-label={c.label} className="wrap bis-services">{c.features.map(([title,,cta],i)=>{const Icon=icons[i];return <a href={i===2?'/verify':'/#signin'} key={title}><Icon size={22}/><span><strong>{title}</strong><small>{cta}</small></span><ChevronRight size={16}/></a>;})}</nav></main>;
}

export function Help() {
  return <main className="wrap inner-page" id="main"><p className="section-label"><span/>INFORMATION CENTER</p><h1>Help & support</h1><div className="info-grid"><section className="panel" id="how"><h2>How it works</h2><ol><li>Beneficiaries sign in with their mobile number and a one-time code (OTP), or with a passkey. Staff sign in with their assigned email account.</li><li>Beneficiaries can create a synthetic household and submit it for review.</li><li>Once both assigned reviewers approve the request, issue and download your test card.</li><li>Anyone with the signed QR code can check the card status.</li></ol><a href="/#signin">Go to sign-in <span aria-hidden>→</span></a></section><section className="panel" id="notices"><h2>Announcements</h2><p>This is an independent demonstration. It is not operated by NHA or the Government of India and cannot determine PM-JAY eligibility or complete government verification.</p><a href="https://beneficiary.nha.gov.in/" rel="noreferrer">Visit the official beneficiary website <span aria-hidden>↗</span></a></section><section className="panel"><h2>Frequently asked questions</h2><details><summary>Who can see my household?</summary><p>Only your account, authorized staff assigned to your record, and designated administrators can view that household.</p></details><details><summary>Why is my card not ready?</summary><p>Both assigned approvers must approve the test request before you can issue a card.</p></details><details><summary>How do I contact support?</summary><p>Sign in and open Support in the workspace to submit a ticket. Do not include real identity or medical information.</p></details></section><section className="panel" id="privacy"><h2>Privacy & terms</h2><p>SecureTrust stores your sign-in email through Supabase and records workflow events for accountability. The public QR check does not display names or dates of birth. This site does not ask for Aadhaar details or capture face images.</p><p>Use only synthetic data. Test cards do not confer coverage, establish identity, or authorize treatment.</p></section></div></main>;
}

export function Footer() {
  return <footer className="bis-footer"><div className="wrap footer-inner"><Brand/><p>Independent demonstration. Not a government service.</p><div><a href="/help#privacy">Privacy & terms</a><a href="/help"><CircleHelp size={15}/> Help center</a></div></div></footer>;
}
