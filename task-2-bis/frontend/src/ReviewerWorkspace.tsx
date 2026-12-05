import { ClipboardList, LogOut, SearchCheck, ShieldAlert } from 'lucide-react';
import { Link, NavLink, Route, Routes } from 'react-router-dom';
import { CaseReview } from './CaseReview';
import { ReviewList } from './ReviewList';
import { CardActions } from './CardActions';
import { unified } from './api';
import { SecurityAlerts } from './WorkflowSecurity';

export function ReviewerWorkspace({ role, csrfToken, signingOut, logoutError, onLogout }: {
  role: 'ISA' | 'SHA';
  csrfToken: string;
  signingOut: boolean;
  logoutError: string;
  onLogout: () => void;
}) {
  return (
    <section className="workspace-card reviewer-workspace">
      <div className="reviewer-header">
        <div><p className="eyebrow">Beneficiary identification</p><h1>{role} review workspace</h1></div>
        <button className="outline" disabled={signingOut} onClick={onLogout}>
          <LogOut size={17} /> {signingOut ? 'Signing out…' : 'Sign out'}
        </button>
      </div>
      {logoutError && <p className="error" role="alert">{logoutError}</p>}
      <nav className="review-nav" aria-label="Review workspace">
        <NavLink to="/review" end><ClipboardList size={17} /> Worklist</NavLink>
        <NavLink to="/review/status"><SearchCheck size={17} /> Card status</NavLink>
        {role === 'SHA' && <NavLink to="/review/card-actions"><ShieldAlert size={17} /> Card actions</NavLink>}
        {unified && role === 'SHA' && <NavLink to="/review/security"><ShieldAlert size={17} /> Security monitoring</NavLink>}
      </nav>
      <Routes>
        <Route index element={<ReviewList key="worklist" />} />
        <Route path="status" element={<ReviewList key="status" statusLookup />} />
        <Route path="cases/:reference" element={<CaseReview csrfToken={csrfToken} />} />
        {role === 'SHA' && <Route path="card-actions" element={<CardActions csrfToken={csrfToken} />} />}
        {unified && role === 'SHA' && <Route path="security" element={<SecurityAlerts reviewer />} />}
        <Route path="*" element={<section className="review-body"><h2>Page unavailable</h2>
          <Link className="help-link" to="/review">Go to worklist</Link></section>} />
      </Routes>
    </section>
  );
}
