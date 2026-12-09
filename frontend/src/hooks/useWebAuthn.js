import { useState, useEffect } from 'react';
import {
  isWebAuthnSupported,
  authenticateWithPasskey,
  registerPasskey,
  getRegisteredPasskeys,
  revokePasskey,
  renamePasskey,
} from '../services/webauthn';
import { useAuth } from './useAuth';

export function useWebAuthn() {
  const { loginSuccess } = useAuth();
  const [supported, setSupported] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [credentials, setCredentials] = useState([]);

  useEffect(() => {
    setSupported(isWebAuthnSupported());
  }, []);

  const loginWithPasskey = async (userId = null, accountType) => {
    setLoading(true);
    setError(null);
    try {
      const data = await authenticateWithPasskey(userId, accountType);
      loginSuccess(data.user);
      return data;
    } catch (err) {
      setError(err.response?.data?.error || err.message || 'Passkey authentication failed.');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const addPasskey = async (name, password) => {
    setLoading(true);
    setError(null);
    try {
      const data = await registerPasskey(name, password);
      await fetchCredentials();
      return data;
    } catch (err) {
      setError(err.message || 'Passkey registration failed.');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const fetchCredentials = async () => {
    try {
      const list = await getRegisteredPasskeys();
      setCredentials(list);
    } catch (err) {
      console.error('Failed to fetch credentials:', err);
    }
  };

  const removePasskey = async (id) => {
    setLoading(true);
    try {
      await revokePasskey(id);
      await fetchCredentials();
    } catch (err) {
      setError(err.message || 'Failed to revoke passkey.');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  const updatePasskeyName = async (id, name) => {
    setLoading(true);
    try {
      await renamePasskey(id, name);
      await fetchCredentials();
    } catch (err) {
      setError(err.message || 'Failed to rename passkey.');
      throw err;
    } finally {
      setLoading(false);
    }
  };

  return {
    supported,
    loading,
    error,
    setError,
    credentials,
    loginWithPasskey,
    addPasskey,
    fetchCredentials,
    removePasskey,
    updatePasskeyName,
  };
}
