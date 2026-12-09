import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import GovBanner from './components/layout/GovBanner';
import Header from './components/layout/Header';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import BeneficiaryDashboard from './pages/BeneficiaryDashboard';
import OperatorDashboard from './pages/OperatorDashboard';
import CscOperatorDashboard from './pages/CscOperatorDashboard';
import AgencyOperatorDashboard from './pages/AgencyOperatorDashboard';
import IsaApproverDashboard from './pages/IsaApproverDashboard';
import ShaApproverDashboard from './pages/ShaApproverDashboard';
import SecuritySettings from './pages/SecuritySettings';

function AppContent() {
  const { isAuthenticated, isBeneficiary, isCscOperator, isAgencyOperator, isIsaApprover, isShaApprover, initialLoading } = useAuth();
  const [currentView, setCurrentView] = useState('dashboard'); // 'dashboard' | 'security'
  const [authView, setAuthView] = useState(() => {
    return window.location.pathname === '/register' ? 'register' : 'login';
  });

  useEffect(() => {
    if (!isAuthenticated) setCurrentView('dashboard');
  }, [isAuthenticated]);

  // Keep browser history synced with view
  const navigateToRegister = () => {
    setAuthView('register');
    window.history.pushState({}, '', '/register');
  };

  const navigateToLogin = () => {
    setAuthView('login');
    window.history.pushState({}, '', '/');
  };

  // Listen to browser back/forward buttons
  useEffect(() => {
    const handlePopState = () => {
      if (window.location.pathname === '/register') {
        setAuthView('register');
      } else {
        setAuthView('login');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  return (
    <div className="app-wrapper">
      {/* 1. Government of India Top Banner */}
      <GovBanner />

      {/* 2. Main PM-JAY & NHA Header */}
      <Header currentView={currentView} setCurrentView={setCurrentView} />

      {/* 3. Main Body Content */}
      <main className="main-content">
        {initialLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '350px', gap: '1rem' }}>
            <div className="animate-spin" style={{ width: '36px', height: '36px', border: '3px solid var(--border-light)', borderTopColor: 'var(--gov-blue-dark)', borderRadius: '50%' }} />
            <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>Verifying secure PM-JAY session...</div>
          </div>
        ) : !isAuthenticated ? (
          authView === 'register' ? (
            <RegisterPage onSwitchToLogin={navigateToLogin} />
          ) : (
            <LoginPage onSwitchToRegister={navigateToRegister} />
          )
        ) : currentView === 'security' ? (
          <SecuritySettings onBack={() => setCurrentView('dashboard')} />
        ) : isBeneficiary ? (
          <BeneficiaryDashboard onOpenSecurity={() => setCurrentView('security')} />
        ) : isCscOperator ? (
          <CscOperatorDashboard onOpenSecurity={() => setCurrentView('security')} />
        ) : isAgencyOperator ? (
          <AgencyOperatorDashboard onOpenSecurity={() => setCurrentView('security')} />
        ) : isIsaApprover ? (
          <IsaApproverDashboard onOpenSecurity={() => setCurrentView('security')} />
        ) : isShaApprover ? (
          <ShaApproverDashboard onOpenSecurity={() => setCurrentView('security')} />
        ) : (
          <OperatorDashboard onOpenSecurity={() => setCurrentView('security')} />
        )}
      </main>

      <footer className="gov-footer">
        <div className="container gov-footer-content">
          <div>
            <strong>PM-JAY SecureTrust</strong>
            <div>Final-year CSE project for authentication, verification, and recovery.</div>
          </div>
          <details>
            <summary>Project data and privacy</summary>
            <p>Use synthetic records in this academic environment. Passkey biometric processing stays on the authenticator.</p>
          </details>
        </div>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
