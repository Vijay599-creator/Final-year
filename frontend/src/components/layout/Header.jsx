import React from 'react';
import { ShieldCheck, LogOut, KeyRound } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

export default function Header({ currentView, setCurrentView }) {
  const { user, isAuthenticated, logout, logoutError } = useAuth();

  return (
    <header className="gov-main-header">
      <div className="container gov-header-content">
        <div className="gov-branding-group">
          {/* Official Emblem & PM-JAY Emblem Motif */}
          <div className="emblem-icon" aria-hidden="true">
            <svg width="40" height="48" viewBox="0 0 40 48" fill="none">
              <path d="M20 2L4 9V22C4 32.5 10.8 42.3 20 45C29.2 42.3 36 32.5 36 22V9L20 2Z" fill="#0D47A1" stroke="#E65100" strokeWidth="2"/>
              <path d="M20 12V34M12 23H28" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round"/>
              <circle cx="20" cy="23" r="4" fill="#E65100"/>
            </svg>
          </div>

          <div className="brand-titles">
            <span className="brand-hindi">आयुष्मान भारत - प्रधानमंत्री जन आरोग्य योजना</span>
            <span className="brand-english">Ayushman Bharat - PM-JAY</span>
            <span className="brand-sub">SecureTrust · Final-year CSE project</span>
          </div>
        </div>

        <div className="header-meta">
          {import.meta.env.VITE_BIS_PORTAL === 'true' && (
            <a className="btn btn-secondary" href="/bis/">BIS Workflow Lab</a>
          )}
          <div className="nha-badge">
            <ShieldCheck size={16} />
            <span>FIDO2 / Passkey Enabled</span>
          </div>

          {isAuthenticated && (
            <div className="header-session-actions">
              <button
                className={`btn btn-secondary ${currentView === 'security' ? 'active' : ''}`}
                style={{ minHeight: '38px', padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                onClick={() => setCurrentView(currentView === 'security' ? 'dashboard' : 'security')}
                title="Manage Passkeys & Security"
              >
                <KeyRound size={16} />
                <span>Security & Passkeys</span>
              </button>

              <button
                className="btn btn-secondary"
                style={{ minHeight: '38px', padding: '0.4rem 0.75rem', fontSize: '0.85rem' }}
                onClick={logout}
                title="Sign out securely"
              >
                <LogOut size={16} />
                <span>Sign Out</span>
              </button>
            </div>
          )}
        </div>
      </div>
      {logoutError && <div className="container alert alert-error" role="alert">{logoutError}</div>}
    </header>
  );
}
