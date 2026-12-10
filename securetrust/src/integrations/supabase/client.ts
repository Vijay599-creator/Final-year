import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://svgoqdurftehcrmeccvo.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_einp3TYU55ftbGMDygEZUA_JnMLlNvx';

// Email callbacks need the one-time PKCE verifier after navigating back. Keep
// access and refresh tokens only in memory; reloading requires signing in again.
const memory = new Map<string, string>();
const storage = {
  getItem: (key: string) => key.endsWith('-code-verifier') ? window.sessionStorage.getItem(key) : memory.get(key) ?? null,
  setItem: (key: string, value: string) => { if (key.endsWith('-code-verifier')) window.sessionStorage.setItem(key, value); else memory.set(key, value); },
  removeItem: (key: string) => { if (key.endsWith('-code-verifier')) window.sessionStorage.removeItem(key); else memory.delete(key); },
};

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { flowType: 'pkce', persistSession: true, storage },
});
