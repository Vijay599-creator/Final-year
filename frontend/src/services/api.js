import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json', 'X-Session-Mode': 'cookie' },
});

const renewable = new Set(['AUTH_REQUIRED', 'TOKEN_EXPIRED', 'SESSION_REVOKED']);
let pendingRefresh;

function refreshSession() {
  if (!pendingRefresh) {
    const renew = async () => {
      // A different request or tab may have refreshed the cookies already.
      try {
        await api.get('/auth/session', { skipSessionRefresh: true });
        return;
      } catch (error) {
        if (error.response?.status !== 401) throw error;
      }
      await api.post('/auth/refresh', {}, { skipSessionRefresh: true });
    };

    const locks = navigator.locks;
    pendingRefresh = (locks ? locks.request('pmjay-session-refresh', renew) : renew())
      .finally(() => { pendingRefresh = undefined; });
  }
  return pendingRefresh;
}

api.interceptors.response.use(undefined, async (error) => {
  const config = error.config;
  if (!config || config.skipSessionRefresh || error.response?.status !== 401 ||
    !renewable.has(error.response?.data?.code)) {
    throw error;
  }
  try {
    await refreshSession();
  } catch (refreshError) {
    if ([401, 403].includes(refreshError.response?.status)) {
      window.dispatchEvent(new Event('pmjay_auth_expired'));
    }
    throw refreshError;
  }
  return api({ ...config, skipSessionRefresh: true });
});

export default api;
