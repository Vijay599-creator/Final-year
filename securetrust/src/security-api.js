import { supabase } from './integrations/supabase/client';

export async function security(action, input = {}) {
  const { data, error } = await supabase.functions.invoke('securetrust-security', { body: { action, ...input } });
  if (!error) return data;
  let message = '';
  try {
    const payload = await error.context?.json?.();
    if (typeof payload?.error === 'string') message = payload.error;
  } catch { /* fall through to the generic message below */ }
  if (!message && typeof error.message === 'string' && error.message && !/failed to send|fetch/i.test(error.message)) message = error.message;
  throw new Error(message || 'Security service unavailable for this portal.');
}

export async function acceptSession(tokens) {
  if (typeof tokens?.access_token !== 'string' || typeof tokens?.refresh_token !== 'string') throw Error('No session was returned.');
  const { error } = await supabase.auth.setSession(tokens);
  if (error) throw Error('Unable to open a session. Please sign in again.');
}

export function securityError(error) {
  return ['AbortError', 'NotAllowedError', 'InvalidStateError'].includes(error.name)
    ? 'The passkey operation was cancelled, is not available on this device, or timed out.' : error.message;
}
