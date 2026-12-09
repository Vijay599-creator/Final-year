import React, { createContext, useContext, useState, useEffect } from 'react';
import api from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [logoutError, setLogoutError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [selectedRole, setSelectedRole] = useState('beneficiary'); // 'beneficiary' | 'operator'

  const loginSuccess = (userData) => {
    setLogoutError(null);
    setUser(userData);
  };

  const logout = async () => {
    setLogoutError(null);
    try {
      await api.post('/auth/logout');
      setUser(null);
    } catch (error) {
      if ([401, 403].includes(error.response?.status)) setUser(null);
      else setLogoutError('Could not sign out. Try again.');
    }
  };

  useEffect(() => {
    const handleExpired = () => setUser(null);
    try {
      localStorage.removeItem('pmjay_token');
      localStorage.removeItem('pmjay_user');
    } catch {
      // Browser storage can be disabled.
    }
    window.addEventListener('pmjay_auth_expired', handleExpired);
    return () => window.removeEventListener('pmjay_auth_expired', handleExpired);
  }, []);

  // Check active server-side session on mount/refresh
  useEffect(() => {
    let isMounted = true;
    async function restoreSession() {
      try {
        const res = await api.get('/auth/session');
        if (isMounted && res.data?.user) {
          setUser(res.data.user);
        }
      } catch (err) {
        if (isMounted && err.response?.status === 401) {
          // If no active session, clear local state
          setUser(null);
        }
      } finally {
        if (isMounted) setInitialLoading(false);
      }
    }
    restoreSession();
    return () => { isMounted = false; };
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        setLoading,
        initialLoading,
        selectedRole,
        setSelectedRole,
        loginSuccess,
        logout,
        logoutError,
        isAuthenticated: !!user,
        isBeneficiary: user?.role === 'beneficiary',
        isHospitalOperator: user?.role === 'hospital_operator',
        isCscOperator: user?.role === 'csc_operator',
        isAgencyOperator: user?.role === 'agency_operator',
        isIsaApprover: user?.role === 'isa_approver',
        isShaApprover: user?.role === 'sha_approver',
        isAdmin: user?.role === 'admin',
        isAuditor: user?.role === 'auditor',
        isOperator: user && user.role !== 'beneficiary',
        isStaff: user && ['hospital_operator', 'csc_operator', 'agency_operator', 'isa_approver', 'sha_approver', 'admin', 'auditor'].includes(user.role),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
