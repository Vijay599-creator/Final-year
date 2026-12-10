import { supabase } from './integrations/supabase/client';

export async function security(action, input = {}) {
  const { data, error } = await supabase.functions.invoke('securetrust-security', { body: { action, ...input } });
  if (!error) return data;
  const payload = await error.context?.json?.().catch(() => null);
  throw new Error(typeof payload?.error === 'string' ? payload.error : 'Security service unavailable for this portal.');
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
