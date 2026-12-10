import React, { createContext, useContext, useEffect, useState } from 'react';
import { isAuthApiError } from '@supabase/supabase-js';
import { supabase } from './integrations/supabase/client';

const Session = createContext(null);
export const useSession = () => useContext(Session);
export function authError(error) {
  if (isAuthApiError(error) && error.status === 429) return 'Too many requests. Wait a few minutes and try again.';
  if (isAuthApiError(error) && error.code === 'weak_password') return 'Choose a stronger password and try again.';
  return 'Unable to complete the account request. Check the details or try again later.';
}
export function SessionContextProvider({ children }) {
  const [session, setSession] = useState(undefined);
  const [recovering, setRecovering] = useState(false);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, current) => {
      setSession(current);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
      if (event === 'SIGNED_OUT') setRecovering(false);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return <Session.Provider value={{ session, recovering, setRecovering }}>{children}</Session.Provider>;
}
