import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { ArrowLeft, CircleHelp, LogOut, ShieldCheck } from 'lucide-react';
import { Login } from './Login';
import { FamilySearch } from './FamilySearch';
import { CscSignIn } from './CscSignIn';
import { OperatorWorkspace } from './OperatorWorkspace';
import { BeneficiaryEkyc } from './BeneficiaryEkyc';
import { ReviewerWorkspace } from './ReviewerWorkspace';
import { FamilyChanges } from './FamilyChanges';
import { AgencyWorkspace } from './AgencyWorkspace';
import { CardDelivery } from './CardDelivery';
import { RoleSwitch, roleLabels } from './RoleSwitch';
import { SharedDemoCard } from './SharedDemoCard';
import { api, unified, type Role, type Session } from './api';
import { SecureTrustPanel, signOutSecureTrust } from './SecureTrust';
import './styles.css';

const roleWorkspaces: Partial<Record<Role, string>> = {
  OPERATOR: '/operator', CSC: '/operator', ISA: '/review', SHA: '/review', AGENCY: '/agency',
};

const faq = [
  ['Who is eligible?', 'The manual describes eligibility for families in the SECC 2011 data and for eligible families under state schemes. This lab uses sample households.'],
  ['Is the Ayushman card free?', 'The manual says eligible beneficiaries can obtain the card free of charge.'],
  ['How many cards can a family receive?', 'Each eligible family member can receive one card. The manual lists no restriction on the age or size of the family.'],
  ['Who can add a family member?', 'The manual assigns the family addition action to an operator after beneficiary verification. Supporting documents vary by state and may include a birth or marriage certificate or a ration card.'],
  ['How do I sign in?', 'Beneficiaries use a mobile number. Operators use a registered mobile number or user ID. This lab provides synthetic accounts and challenges for both entries.'],
  ['How are families found?', 'The manual describes lookup by family ID, name, Aadhaar, state ID, and rural or urban location. The prototype uses synthetic identifiers.'],
  ['Who can link an identity?', 'The manual assigns the Aadhaar linking action to an operator. Any linking in the prototype will use synthetic identities.'],
];

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const navigate = useNavigate();

  const reload = useCallback(async () => {
    setError('');
    try {
      setSession(await api<Session>('/session'));
    } catch {
      setError('Start the BIS demo API and try again.');
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  async function logout() {
    if (!session) return;
    setSigningOut(true);
    setError('');
    try {
      await api('/auth/logout', session.csrfToken, {});
      if (session.user?.secureTrust) await signOutSecureTrust();
      setSession(null);
      navigate('/');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSigningOut(false);
    }
  }

  async function switchRole(target: Role) {
    if (!session?.user) throw new Error('Sign in to choose an assigned role.');
    await api('/session/role', session.csrfToken, { role: target });
    setSession(null);
    navigate('/', { replace: true });
    await reload();
  }

  const role = session?.user?.role;
  const home = role && roleWorkspaces[role];
  const isOperator = role === 'OPERATOR' || role === 'CSC';
  function operatorPage(search: boolean) {
    if (session?.user && isOperator) {
      return <OperatorWorkspace key={session.user.accountId} session={session} user={session.user} search={search}
        signingOut={signingOut} logoutError={error} onLogout={() => void logout()} />;
    }
    return <section className="workspace-card">
      <h1>{error ? 'Sign-in unavailable' : session ? 'Operator sign-in required' : 'Checking your session…'}</h1>
      <Link className="help-link" to="/">Go to sign-in</Link>
    </section>;
  }

  return (
    <div className="site">
      <header className="site-header">
        <Link className="brand" to="/"><span className="brand-icon"><ShieldCheck size={22} /></span>
          <span>{unified ? 'PM-JAY SecureTrust' : 'BIS Workflow Lab'}</span></Link>
        <span className="demo-label">Independent prototype</span>
        {session?.user && <RoleSwitch key={session.user.role} current={session.user.role}
          assigned={session.assignedRoles} onSwitch={switchRole} />}
        {import.meta.env.BASE_URL === '/bis/' && <a className="help-link" href="/">SecureTrust</a>}
        {unified && session?.user?.secureTrust && <Link className="help-link" to="/security">Account security</Link>}
        <Link className="help-link" to="/faq"><CircleHelp size={18} /> FAQ</Link>
      </header>
      <main>
        <Routes>
          <Route path="/" element={home ? <Navigate to={home} replace /> : session?.user ? (
            <section className="workspace-card">
              <div className="brand-icon"><ShieldCheck size={22} /></div>
              <p className="eyebrow">{roleLabels[session.user.role]} workspace</p>
              <h1>Welcome, {session.user.name}</h1>
              <p className="muted">Your demonstration session is active.</p>
              {error && <p role="alert" className="error">{error}</p>}
              {session.user.role === 'BENEFICIARY' && (
                <div><Link className="help-link" to="/beneficiary/search">Search family records</Link></div>
              )}
              <button className="outline" disabled={signingOut} onClick={() => void logout()}>
                <LogOut size={17} /> {signingOut ? 'Signing out…' : 'Sign out'}
              </button>
            </section>
          ) : session ? (
            <Login session={session} onLogin={() => void reload()} />
          ) : (
            <section className="workspace-card" aria-live="polite">
              <h1>{error ? 'Sign-in unavailable' : 'Opening the workflow lab…'}</h1>
              {error && <><p role="alert" className="error">{error}</p>
                <button className="outline" onClick={() => void reload()}>Try again</button></>}
            </section>
          )} />
          <Route path="/sign-in/csc" element={session?.user ? <Navigate to="/" replace /> : session ? (
            <CscSignIn session={session} onLogin={() => void reload()} />
          ) : (
            <section className="workspace-card" aria-live="polite">
              <h1>{error ? 'Sign-in unavailable' : 'Opening CSC sign-in…'}</h1>
              {error && <button className="outline" onClick={() => void reload()}>Try again</button>}
            </section>
          )} />
          <Route path="/operator" element={operatorPage(false)} />
          <Route path="/operator/families" element={operatorPage(true)} />
          <Route path="/operator/family-changes/:kind/:targetId" element={session?.user && isOperator
            ? <FamilyChanges key={session.user.accountId} session={session} /> : operatorPage(false)} />
          <Route path="/operator/delivery/:reference" element={session?.user && isOperator
            ? <CardDelivery key={session.user.accountId} agency={false} csrfToken={session.csrfToken} /> : operatorPage(false)} />
          <Route path="/agency" element={session && role === 'AGENCY' ? (
            <AgencyWorkspace csrfToken={session.csrfToken} signingOut={signingOut} logoutError={error} onLogout={() => void logout()} />
          ) : <section className="workspace-card"><h1>{session ? 'Agency sign-in required' : 'Checking your session…'}</h1>
            <Link className="help-link" to="/">Go to sign-in</Link></section>} />
          <Route path="/agency/delivery/:reference" element={session && role === 'AGENCY' ? (
            <CardDelivery agency csrfToken={session.csrfToken} />
          ) : <section className="workspace-card"><h1>{session ? 'Agency sign-in required' : 'Checking your session…'}</h1>
            <Link className="help-link" to="/">Go to sign-in</Link></section>} />
          <Route path="/review/*" element={session && (role === 'ISA' || role === 'SHA') ? (
            <ReviewerWorkspace key={role} role={role} csrfToken={session.csrfToken}
              signingOut={signingOut} logoutError={error} onLogout={() => void logout()} />
          ) : (
            <section className="workspace-card">
              <h1>{error ? 'Sign-in unavailable' : session ? 'Reviewer sign-in required' : 'Checking your session…'}</h1>
              <Link className="help-link" to="/">Go to sign-in</Link>
            </section>
          )} />
          <Route path="/ekyc/members/:memberId" element={session?.user && (isOperator || session.user.role === 'BENEFICIARY') ? (
            <BeneficiaryEkyc key={session.user.accountId} session={session} />
          ) : (
            <section className="workspace-card">
              <h1>{error ? 'Sign-in unavailable' : session ? 'Beneficiary or operator sign-in required' : 'Checking your session…'}</h1>
              <Link className="help-link" to="/">Go to sign-in</Link>
            </section>
          )} />
          <Route path="/beneficiary/search" element={session?.user?.role === 'BENEFICIARY' ? <FamilySearch /> : (
            <section className="workspace-card">
              <h1>{session ? 'Beneficiary sign-in required' : 'Checking your session…'}</h1>
              <Link className="help-link" to="/">Go to sign-in</Link>
            </section>
          )} />
          <Route path="/shared-card" element={<SharedDemoCard />} />
          {unified && <Route path="/security" element={session === null ? (
            <section className="workspace-card"><p role="status">Checking your session…</p></section>
          ) : session.user?.secureTrust ? (
            <SecureTrustPanel onBack={() => navigate('/')} />
          ) : <Navigate to="/" replace />} />}
          <Route path="/faq" element={
            <section className="workspace-card faq">
              <Link className="help-link back" to="/"><ArrowLeft size={17} /> Back to sign-in</Link>
              <h1>Frequently asked questions</h1>
              {faq.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
            </section>
          } />
          <Route path="*" element={<section className="workspace-card"><h1>Page unavailable</h1>
            <Link className="help-link" to="/">Go to sign-in</Link></section>} />
        </Routes>
      </main>
      <footer className="site-footer">BIS Workflow Lab<span>PM-JAY workflow demonstration · Synthetic records only</span></footer>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <BrowserRouter basename={import.meta.env.BASE_URL}><App /></BrowserRouter>,
);
