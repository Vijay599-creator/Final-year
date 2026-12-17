import { createClient, type User } from 'npm:@supabase/supabase-js@2.120.0';
import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse } from 'npm:@simplewebauthn/server@13.2.2';
import { split, combine } from 'npm:shamir-secret-sharing@0.0.4';

const url = Deno.env.get('SUPABASE_URL')!;
const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const db = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: authOptions });
const auth = () => createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { auth: authOptions });
const configuredOrigin = (() => { try { const parsed = new URL(Deno.env.get('SECURETRUST_ORIGIN') ?? ''); return parsed.origin === (Deno.env.get('SECURETRUST_ORIGIN') ?? '') && (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost')) ? parsed.origin : ''; } catch { return ''; } })();
type OriginCtx = { origin: string; rpId: string };
function originCtx(requestOrigin: string | null): OriginCtx {
  const candidate = requestOrigin && (requestOrigin === configuredOrigin || isLocalhostOrigin(requestOrigin)) ? requestOrigin : configuredOrigin;
  try {
    const parsed = new URL(candidate);
    return { origin: parsed.origin, rpId: parsed.hostname };
  } catch { return { origin: '', rpId: '' }; }
}
function isLocalhostOrigin(value: string) {
  try { const parsed = new URL(value); return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'); } catch { return false; }
}
const synthetic = Deno.env.get('SECURETRUST_SYNTHETIC_FACE') === 'enabled';
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const enc = new TextEncoder();
const encode = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const decode = (text: string) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const hex = (value: ArrayBuffer) => Array.from(new Uint8Array(value), (v) => v.toString(16).padStart(2, '0')).join('');
const proof = async (id: string, secret: Uint8Array) => hex(await crypto.subtle.digest('SHA-256', enc.encode(`securetrust-recovery-v1:${id}:${encode(secret)}`)));
const otpHash = async (mobile: string, code: string, purpose: OtpPurpose, binding = '') =>
  hex(await crypto.subtle.digest('SHA-256', enc.encode(JSON.stringify([purpose, mobile, binding, code]))));
const normalizeMobile = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s()-]/g, '').replace(/^\+/, '');
  if (/^91\d{10}$/.test(digits)) return digits;
  if (/^\d{10}$/.test(digits)) return `91${digits}`;
  return null;
};
// Aadhaar numbers are never stored in plaintext. We keep only a peppered
// SHA-256 hash (pepper from server env, never shipped to the browser) and
// validate the Verhoeff checksum before any lookup. Synthetic demo data only.
const normalizeAadhaar = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const digits = value.replace(/[\s-]/g, '');
  return /^\d{12}$/.test(digits) ? digits : null;
};
const VERHOEFF_D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VERHOEFF_P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 5, 6, 4, 1, 0],
  [0, 3, 4, 6, 2, 1, 7, 5, 8, 9],
];
function verhoeffValid(digits: string): boolean {
  let c = 0;
  for (let i = 0; i < digits.length; i++) {
    const digit = Number(digits[digits.length - 1 - i]);
    c = VERHOEFF_D[c][VERHOEFF_P[i % 8][digit]];
  }
  return c === 0;
}
async function aadhaarHash(digits: string): Promise<string> {
  // Dedicated AADHAAR_PEPPER preferred; fall back to the service-role key,
  // which also never leaves the server. Changing the pepper later would
  // invalidate existing hashes, so set it before first use in production.
  const pepper = Deno.env.get('AADHAAR_PEPPER') ?? Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!pepper) throw new RequestError(503, 'Aadhaar sign-in is not configured on this portal.');
  return hex(await crypto.subtle.digest('SHA-256', enc.encode(`securetrust-aadhaar-v1:${pepper}:${digits}`)));
}
async function beneficiaryByAadhaarHash(hash: string) {
  const profile = checked(await db.from('st_profiles').select('id,role,mobile').eq('aadhaar_hash', hash).maybeSingle());
  if (!profile || profile.role !== 'beneficiary') return null;
  const account = await db.auth.admin.getUserById(profile.id);
  if (account.error || !account.data.user?.email || !account.data.user.email_confirmed_at) return null;
  return { user: account.data.user, mobile: profile.mobile as string | null };
}

class RequestError extends Error { constructor(readonly status: number, message: string) { super(message); } }
function bad(message = 'The security proof could not be verified.'): never { throw new RequestError(400, message); }
function checked<T>(result: { data: T; error: unknown }): T { if (result.error) throw Error('Security storage operation failed'); return result.data; }
async function limit(lane: string, max: number) {
  if (!checked(await db.rpc('st_security_limit', { lane, max_hits: max, seconds: 60 }))) throw new RequestError(429, 'Too many requests. Wait one minute.');
}
async function audit(actor: string, operation: string, target: string | null = null) { checked(await db.rpc('st_security_event', { actor, operation, target })); }
async function principal(req: Request) {
  const token = req.headers.get('Authorization')?.match(/^Bearer ([^\s]+)$/i)?.[1];
  if (!token || token.length > 8192) throw new RequestError(401, 'Sign in to continue.');
  const { data, error } = await auth().auth.getUser(token);
  if (error || !data.user) throw new RequestError(401, 'Sign in to continue.');
  return data.user;
}
async function requirePassword(user: User, password: unknown) {
  if (!user.email || typeof password !== 'string' || password.length < 1 || password.length > 256) bad('Enter your current password.');
  const { data, error } = await auth().auth.signInWithPassword({ email: user.email!, password: password as string });
  if (error || data.user?.id !== user.id || !data.session) bad('The current password could not be verified.');
  // Password confirmation is not a second browser session. Revoke its refresh token.
  const revoked = await db.auth.admin.signOut(data.session!.access_token, 'local');
  if (revoked.error) throw Error('Unable to close proof session');
}
async function ticket(kind: 'register' | 'authenticate' | 'operator', challenge: string, owner: string | null, minutes = 2) {
  checked(await db.from('st_security_challenges').delete().lt('expires_at', new Date().toISOString()));
  const row = checked(await db.from('st_security_challenges').insert({ kind, challenge, owner_id: owner, expires_at: new Date(Date.now() + minutes * 60000).toISOString() }).select('id').single());
  return row!.id;
}
async function take(id: unknown, purpose: string, actor: string | null = null) {
  if (typeof id !== 'string' || !uuid.test(id)) bad();
  const challenge = checked(await db.rpc('st_security_take', { ticket: id, purpose, actor }));
  if (typeof challenge !== 'string') throw new RequestError(400, 'The challenge expired or was already used. Start again.');
  return challenge;
}
async function eligible(owner: string, staff = false) {
  const account = await db.auth.admin.getUserById(owner);
  const factors = await db.auth.admin.mfa.listFactors({ userId: owner });
  const profile = checked(await db.from('st_profiles').select('role').eq('id', owner).maybeSingle());
  const user = account.data.user;
  if (account.error || factors.error || !user?.email || !user.email_confirmed_at || !profile?.role || (staff ? profile.role === 'beneficiary' : profile.role !== 'beneficiary') || factors.data?.factors.some((f) => f.status === 'verified')) bad('This account cannot use alternative sign-in. Sign in with your password instead.');
  return user!;
}
async function beneficiaryByMobile(mobile: string) {
  const profile = checked(await db.from('st_profiles').select('id,role').eq('mobile', mobile).maybeSingle());
  if (!profile || profile.role !== 'beneficiary') return null;
  const account = await db.auth.admin.getUserById(profile.id);
  if (account.error || !account.data.user?.email || !account.data.user.email_confirmed_at) return null;
  return account.data.user;
}
async function ensureBeneficiary(mobile: string) {
  const existing = await beneficiaryByMobile(mobile);
  if (existing) return existing;
  const email = `m${mobile}@securetrust.local`;
  const created = await db.auth.admin.createUser({ email, email_confirm: true, user_metadata: { mobile } });
  if (created.error || !created.data.user) throw Error('Unable to create the beneficiary account');
  const profile = checked(await db.from('st_profiles').select('role').eq('id', created.data.user.id).maybeSingle());
  if (!profile) {
    checked(await db.from('st_profiles').insert({ id: created.data.user.id, role: 'beneficiary', mobile }));
  } else if (profile.role !== 'beneficiary') {
    bad('This mobile number is linked to a staff account. Use the operator sign-in instead.');
  } else {
    checked(await db.from('st_profiles').update({ mobile }).eq('id', created.data.user.id));
  }
  return created.data.user;
}
async function deliverOtpSms(mobile: string, code: string): Promise<'sms'> {
  const authKey = Deno.env.get('MSG91_AUTH_KEY');
  const sender = Deno.env.get('MSG91_SENDER_ID');
  if (!authKey || !sender) throw new RequestError(503, 'SMS delivery is not configured. Contact the portal administrator.');
  try {
    const response = await fetch('https://api.msg91.com/api/v5/sms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', authkey: authKey },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        sender,
        route: '4',
        country: '91',
        sms: [{ message: `Your SecureTrust OTP is ${code}. It is valid for 5 minutes. Do not share it with anyone.`, to: [mobile] }],
      }),
    });
    const result = await response.json();
    if (!response.ok || result.type !== 'success') throw Error('SMS provider rejected the request');
    console.info('[securetrust-security] SMS provider accepted OTP delivery');
    return 'sms';
  } catch {
    console.error('[securetrust-security] SMS delivery failed');
    throw new RequestError(503, 'Unable to send the SMS code. Please try again later.');
  }
}
type OtpPurpose = 'abha' | 'sign_in' | 'card_download' | 'mobile_bind' | 'operator' | 'aadhaar';
async function sendMobileOtp(mobile: string, purpose: OtpPurpose = 'sign_in', binding = '') {
  const latest = checked(await db.from('st_mobile_otps').select('created_at').eq('mobile', mobile).eq('purpose', purpose).is('consumed_at', null).order('created_at', { ascending: false }).limit(1).maybeSingle());
  if (latest && Date.now() - new Date(latest.created_at).getTime() < 30000) {
    throw new RequestError(429, 'Please wait 30 seconds before requesting another code.');
  }
  const code = String(100000 + crypto.getRandomValues(new Uint32Array(1))[0] % 900000);
  const row = checked(await db.from('st_mobile_otps').insert({ mobile, purpose, code_hash: await otpHash(mobile, code, purpose, binding) }).select('id').single());
  try {
    const delivered = await deliverOtpSms(mobile, code);
    return { ok: true, delivered, otpId: row!.id };
  } catch (error) {
    checked(await db.from('st_mobile_otps').delete().eq('id', row!.id));
    throw error;
  }
}
async function verifyMobileOtp(mobile: string, code: unknown, purpose: OtpPurpose = 'sign_in', binding = '') {
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) bad('Enter the 6-digit code sent to your mobile.');
  const taken = checked(await db.rpc('st_mobile_otp_take', { p_mobile: mobile, p_hash: await otpHash(mobile, code, purpose, binding), p_purpose: purpose }));
  if (typeof taken !== 'string') bad('The code is incorrect, expired, or already used. Request a new code.');
  return taken;
}
async function operatorProfile(identifier: string) {
  const wanted = identifier.trim().toLowerCase();
  const pattern = wanted.replace(/[\\%_]/g, '\\$&');
  let profile = checked(await db.from('st_profiles').select('id,role,mobile,access_version').ilike('username', pattern).maybeSingle());
  if (!profile && wanted.includes('@')) {
    for (let page = 1; ; page++) {
      const listed = await db.auth.admin.listUsers({ page, perPage: 200 });
      if (listed.error) throw Error('Unable to look up the operator account');
      const account = listed.data.users.find((u) => u.email?.toLowerCase() === wanted);
      if (account) {
        profile = checked(await db.from('st_profiles').select('id,role,mobile,access_version').eq('id', account.id).maybeSingle());
        break;
      }
      if (listed.data.users.length < 200) break;
    }
  }
  if (!profile || profile.role === 'beneficiary') bad('This operator account was not found. Check the operator ID and try again.');
  const account = await db.auth.admin.getUserById(profile.id);
  if (account.error || !account.data.user?.email || !account.data.user.email_confirmed_at) bad('This operator account cannot sign in.');
  return { account: account.data.user!, profile: profile! };
}
async function cscProfile(identifier: string) {
  const { account, profile } = await operatorProfile(identifier);
  if (profile.role !== 'csc') bad('This CSC account was not found. Check the username and try again.');
  return { account, profile };
}
// Unambiguous alphanumeric charset: excludes 0/O and 1/I/L to avoid reading errors.
const CAPTCHA_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function generateCaptchaCode(length = 5) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CAPTCHA_CHARS[b % CAPTCHA_CHARS.length]).join('');
}
async function issueCaptcha(minutes = 2) {
  const digits = generateCaptchaCode(5);
  const row = checked(await db.from('st_security_challenges').insert({ kind: 'captcha', challenge: digits, owner_id: null, expires_at: new Date(Date.now() + minutes * 60000).toISOString() }).select('id').single());
  return { ticket: row!.id, digits };
}
async function verifyCaptcha(ticket: unknown, answer: unknown) {
  if (typeof ticket !== 'string' || !uuid.test(ticket) || typeof answer !== 'string' || !/^[A-Za-z0-9]{5}$/.test(answer)) bad('Enter the CAPTCHA code shown.');
  const ok = checked(await db.rpc('st_captcha_take', { ticket, answer: answer.toUpperCase() }));
  if (!ok) bad('The CAPTCHA did not match. Refresh and try again.');
}
async function requireOtpProof(user: User, mobile: unknown, code: unknown) {
  const normalized = normalizeMobile(mobile);
  if (!normalized) bad('Enter a valid Indian mobile number.');
  const profile = checked(await db.from('st_profiles').select('mobile').eq('id', user.id).maybeSingle());
  if (!profile || profile.mobile !== normalized) bad('Verify the mobile number linked to this account.');
  await verifyMobileOtp(normalized, code, 'mobile_bind');
}
// Only called with Auth-issued tokens or after getUser(token) succeeds.
function sessionId(token: string): string {
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const id = JSON.parse(atob(payload)).session_id;
  if (typeof id !== 'string' || !uuid.test(id)) bad();
  return id;
}
async function issueSession(user: User, ctx: OriginCtx, staffVersion?: string) {
  // Generate an Auth token for this verified identity without sending mail or exposing the link.
  const email = user.email!;
  const link = await db.auth.admin.generateLink({ type: 'magiclink', email, options: { redirectTo: new URL('/auth/callback', ctx.origin).href } });
  if (link.error || !link.data.properties || link.data.user?.id !== user.id) bad();
  const result = await auth().auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: 'magiclink' });
  const session = result.data.session;
  if (result.error || result.data.user?.id !== user.id || !session) bad();
  if (staffVersion) {
    checked(await db.from('st_staff_sessions').insert({
      actor: user.id, session_id: sessionId(session!.access_token), version: staffVersion,
    }));
  }
  return { access_token: session!.access_token, refresh_token: session!.refresh_token };
}
async function readBody(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json') || !req.body) bad('Expected JSON.');
  const reader = req.body!.getReader(); const chunks: Uint8Array[] = []; let size = 0;
  while (true) { const { value, done } = await reader.read(); if (done) break; size += value.length; if (size > 24576) { await reader.cancel(); throw new RequestError(413, 'Request too large.'); } chunks.push(value); }
  let content: unknown;
  try { const bytes = new Uint8Array(size); let offset = 0; for (const part of chunks) { bytes.set(part, offset); offset += part.length; } content = JSON.parse(new TextDecoder().decode(bytes)); }
  catch { bad('Expected JSON.'); }
  if (!content || typeof content !== 'object' || Array.isArray(content)) bad('Expected a JSON object.');
  return content as Record<string, any>;
}
async function handle(body: Record<string, any>, req: Request, ctx: OriginCtx) {
  const action = body.action;
  if (action === 'captcha_issue') {
    await limit('public:captcha_issue', 120);
    return issueCaptcha();
  }
  if (action === 'mobile_otp_send') {
    await limit('public:mobile_otp_send', 60);
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) bad('Enter a valid Indian mobile number.');
    await limit(`mobile:${mobile}`, 5);
    if (body.purpose && body.purpose !== 'sign_in') bad();
    await verifyCaptcha(body.captchaTicket, body.captcha);
    return sendMobileOtp(mobile);
  }
  if (action === 'mobile_otp_verify') {
    await limit('public:mobile_otp_verify', 120);
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) bad('Enter a valid Indian mobile number.');
    await limit(`mobile:${mobile}`, 10);
    if (body.purpose && body.purpose !== 'sign_in') bad();
    await verifyMobileOtp(mobile, body.code);
    const user = await ensureBeneficiary(mobile);
    await audit(user.id, 'mobile_otp_signed_in');
    return issueSession(user, ctx);
  }
  if (action === 'aadhaar_otp_send') {
    await limit('public:aadhaar_otp_send', 60);
    const aadhaar = normalizeAadhaar(body.aadhaar);
    if (!aadhaar || !verhoeffValid(aadhaar)) bad('Please enter a valid 12-digit Aadhaar number.');
    await verifyCaptcha(body.captchaTicket, body.captcha);
    const found = await beneficiaryByAadhaarHash(await aadhaarHash(aadhaar));
    if (!found) bad('No beneficiary record found for this Aadhaar number.');
    if (!found!.mobile) bad('No mobile number linked to this beneficiary. Please sign in with mobile OTP instead.');
    await limit(`mobile:${found!.mobile}`, 5);
    const sent = await sendMobileOtp(found!.mobile!, 'aadhaar', found!.user.id);
    await audit(found!.user.id, 'aadhaar_otp_sent');
    return { ok: true, delivered: sent.delivered, mobileHint: `+91 ••••••${found!.mobile!.slice(-4)}` };
  }
  if (action === 'aadhaar_otp_verify') {
    await limit('public:aadhaar_otp_verify', 120);
    const aadhaar = normalizeAadhaar(body.aadhaar);
    if (!aadhaar || !verhoeffValid(aadhaar)) bad('Please enter a valid 12-digit Aadhaar number.');
    const found = await beneficiaryByAadhaarHash(await aadhaarHash(aadhaar));
    if (!found || !found.mobile) bad('No beneficiary record found for this Aadhaar number.');
    await limit(`mobile:${found!.mobile}`, 10);
    await verifyMobileOtp(found!.mobile!, body.code, 'aadhaar', found!.user.id);
    await audit(found!.user.id, 'aadhaar_signed_in');
    return issueSession(found!.user, ctx);
  }
  if (action === 'csc_start') {
    await limit('public:csc_start', 60);
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    if (!identifier || identifier.length > 48) bad('Enter the CSC username.');
    await cscProfile(identifier);
    const captcha = await issueCaptcha();
    return { step: 'password', ticket: captcha.ticket, digits: captcha.digits };
  }
  if (action === 'csc_password') {
    await limit('public:csc_password', 60);
    await verifyCaptcha(body.captchaTicket, body.captcha);
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    if (!identifier || identifier.length > 48) bad('Enter the CSC username.');
    const { account, profile } = await cscProfile(identifier);
    if (!account.email || !account.email_confirmed_at) bad('This CSC account cannot sign in.');
    if (typeof body.password !== 'string' || !body.password) bad('Enter the CSC password.');
    const { data, error } = await auth().auth.signInWithPassword({ email: account.email, password: body.password });
    if (error || data.user?.id !== profile.id || !data.session) bad('The CSC password could not be verified.');
    const revoked = await db.auth.admin.signOut(data.session!.access_token, 'local');
    if (revoked.error) throw Error('Unable to close proof session');
    await eligible(profile.id, true);
    if (!profile.mobile) bad('This CSC account has no mobile number linked for BIS verification. Ask your administrator to link one.');
    const otp = await sendMobileOtp(profile.mobile, 'operator');
    const challengeId = await ticket('operator', JSON.stringify({ owner: profile.id, version: profile.access_version, mobile: profile.mobile, otpId: otp.otpId }), null, 10);
    const captcha = await issueCaptcha(10);
    return { step: 'otp', ticket: challengeId, captchaTicket: captcha.ticket, digits: captcha.digits, mobile: `+91 ••••••${profile.mobile.slice(-4)}` };
  }
  if (action === 'operator_password') {
    await limit('public:operator_password', 60);
    await verifyCaptcha(body.captchaTicket, body.captcha);
    const identifier = typeof body.identifier === 'string' ? body.identifier.trim() : '';
    if (!identifier || identifier.length > 64) bad('Enter your operator ID, username, or official email.');
    const { account, profile } = await operatorProfile(identifier);
    if (typeof body.password !== 'string' || !body.password) bad('Enter your password.');
    const { data, error } = await auth().auth.signInWithPassword({ email: account.email!, password: body.password });
    if (error || data.user?.id !== profile.id || !data.session) bad('The operator password could not be verified. Check your operator ID and password.');
    const revoked = await db.auth.admin.signOut(data.session!.access_token, 'local');
    if (revoked.error) throw Error('Unable to close proof session');
    await eligible(profile.id, true);
    if (!profile.mobile) bad('Ask your administrator to link a mobile number before signing in.');
    const otp = await sendMobileOtp(profile.mobile, 'operator');
    const challengeId = await ticket('operator', JSON.stringify({ owner: profile.id, version: profile.access_version, mobile: profile.mobile, otpId: otp.otpId }), null, 10);
    const captcha = await issueCaptcha(10);
    return { step: 'otp', ticket: challengeId, captchaTicket: captcha.ticket, digits: captcha.digits, mobile: `+91 ••••••${profile.mobile.slice(-4)}` };
  }
  if (action === 'operator_otp' || action === 'csc_otp') {
    await limit(`public:${action}`, 60);
    await verifyCaptcha(body.captchaTicket, body.captcha);
    const proof = JSON.parse(await take(body.ticket, 'operator'));
    const profile = checked(await db.from('st_profiles').select('id,role,mobile,access_version').eq('id', proof.owner).maybeSingle());
    if (!profile || profile.role === 'beneficiary' || (action === 'csc_otp' && profile.role !== 'csc') || !profile.mobile || profile.mobile !== proof.mobile) bad('This operator sign-in session expired. Start again.');
    const otpId = await verifyMobileOtp(profile.mobile, body.code, 'operator');
    if (otpId !== proof.otpId) bad('The code belongs to a different sign-in attempt. Start again.');
    if (!proof.version || proof.version !== profile.access_version) bad();
    const account = await eligible(profile.id, true);
    await audit(profile.id, action === 'csc_otp' ? 'csc_signed_in' : 'operator_signed_in');
    return issueSession(account, ctx, proof.version);
  }
  if (action === 'authenticate_options') {
    await limit('public:auth_options', 250);
    const options = await generateAuthenticationOptions({ rpID: ctx.rpId, userVerification: 'required', timeout: 90000 });
    return { options, ticket: await ticket('authenticate', options.challenge, null) };
  }
  if (action === 'authenticate_finish') {
    await limit('public:auth_finish', 250);
    const expectedChallenge = await take(body.ticket, 'authenticate');
    if (typeof body.response?.id !== 'string' || body.response.id.length > 1400) bad();
    const credential = checked(await db.from('st_passkeys').select('id,owner_id,counter,public_key').eq('id', body.response.id).is('revoked_at', null).maybeSingle());
    if (!credential || body.response.response?.userHandle !== encode(enc.encode(credential.owner_id))) throw new RequestError(400, 'The passkey was not recognized.');
    await limit(`assert:${credential.owner_id}`, 18);
    let newCounter: number;
    try {
      const result = await verifyAuthenticationResponse({ response: body.response, expectedChallenge, expectedOrigin: ctx.origin, expectedRPID: ctx.rpId, requireUserVerification: true, credential: { id: credential.id, publicKey: decode(credential.public_key), counter: Number(credential.counter) } });
      if (!result.verified) bad();
      newCounter = result.authenticationInfo.newCounter;
    } catch { return bad(); }
    const user = await eligible(credential.owner_id);
    const updated = checked(await db.from('st_passkeys').update({ counter: newCounter, used_at: new Date().toISOString() }).eq('id', credential.id).is('revoked_at', null).eq('counter', credential.counter).select('id').maybeSingle());
    if (!updated) bad('This passkey changed. Try again.');
    await audit(user.id, 'passkey_signed_in');
    return issueSession(user, ctx);
  }
  if (action === 'recovery_finish') {
    await limit('public:recovery_finish', 120);
    if (!Array.isArray(body.shares) || body.shares.length < 2 || body.shares.length > 8) bad('Enter 2–8 recovery shares, one per line.');
    const parts = body.shares.map((item: unknown) => {
      if (typeof item !== 'string') throw new RequestError(400, 'Invalid recovery share.');
      const result = /^strec1\.([a-f0-9-]{36})\.([A-Za-z0-9_-]{44})$/.exec(item);
      if (!result || !uuid.test(result[1])) throw new RequestError(400, 'Invalid recovery share.');
      return { id: result[1], value: result[2] };
    });
    const id = parts[0].id;
    if (parts.some((part: { id: string }) => part.id !== id) || new Set(parts.map((p: { value: string }) => p.value)).size !== parts.length) bad('Use distinct shares from the same kit.');
    await limit(`kit:${id}`, 6);
    const kit = checked(await db.from('st_recovery_kits').select('owner_id,threshold,share_count').eq('id', id).maybeSingle());
    let candidate: string | null = null;
    if (kit && parts.length >= kit.threshold && parts.length <= kit.share_count) {
      try { const secret = await combine(parts.map((part: { value: string }) => decode(part.value))); candidate = await proof(id, secret); secret.fill(0); } catch { /* Count an invalid reconstruction as an attempt. */ }
    }
    const owner = checked(await db.rpc('st_recover', { kit: id, candidate }));
    if (typeof owner !== 'string') throw new RequestError(400, 'Recovery failed. The kit may be invalid, expired, used or locked.');
    return issueSession(await eligible(owner), ctx);
  }
  const user = await principal(req);
  await limit(`user:${user.id}`, 25);
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: authOptions, global: { headers: { Authorization: req.headers.get('Authorization')! } },
  });
  const role = checked(await caller.rpc('st_role'));
  if (!role) throw new RequestError(403, 'Complete operator sign-in again.');
  if (action === 'abha_send' || action === 'abha_link') {
    const mobile = normalizeMobile(body.mobile);
    if (!mobile || role !== 'beneficiary') bad();
    await limit(`abha:${mobile}:${action}`, 5);
    if (action === 'abha_send') return sendMobileOtp(mobile, 'abha', user.id);
    if (typeof body.beneficiaryId !== 'string' || !uuid.test(body.beneficiaryId) ||
      typeof body.abhaId !== 'string' || !/^ABHA-[A-Z0-9-]{8,20}$/i.test(body.abhaId) ||
      (body.abhaName != null && (typeof body.abhaName !== 'string' || body.abhaName.length > 100)) ||
      (body.abhaDob != null && (typeof body.abhaDob !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.abhaDob))) ||
      (body.abhaGender != null && !['Female', 'Male', 'Other'].includes(body.abhaGender))) bad();
    const owned = checked(await caller.from('st_beneficiaries').select('id').eq('id', body.beneficiaryId).eq('owner_id', user.id).maybeSingle());
    if (!owned) bad('Beneficiary record not found.');
    await verifyMobileOtp(mobile, body.code, 'abha', user.id);
    const linked = checked(await db.from('st_abha_links').upsert({
      beneficiary_id: body.beneficiaryId,
      abha_id: body.abhaId.trim(),
      abha_name: typeof body.abhaName === 'string' ? body.abhaName.trim() || null : null,
      abha_dob: body.abhaDob || null,
      abha_gender: body.abhaGender || null,
      status: 'pending',
      verified_at: null,
    }, { onConflict: 'beneficiary_id' }).select('id,beneficiary_id,abha_id,abha_name,abha_dob,abha_gender,status,linked_at').single());
    await audit(user.id, 'abha_phone_verified', linked!.id);
    return linked;
  }
  if (action === 'card_send' || action === 'card_download') {
    if (typeof body.card !== 'string' || !uuid.test(body.card)) bad();
    const card = checked(await caller.from('st_cards').select('id').eq('id', body.card).eq('status', 'active').is('revoked_at', null).gt('expires_at', new Date().toISOString()).maybeSingle());
    if (!card) bad('Active card not found.');
    const profile = checked(await caller.from('st_profiles').select('mobile').eq('id', user.id).single());
    const mobile = profile?.mobile;
    if (!mobile) bad('A linked mobile number is required.');
    const session = sessionId(req.headers.get('Authorization')!.slice(7));
    const binding = [user.id, session, card!.id].join(':');
    await limit(`card:${user.id}:${action}`, 5);
    if (action === 'card_send') {
      await sendMobileOtp(mobile, 'card_download', binding);
      return { ok: true };
    }
    if (typeof body.code !== 'string' || !/^\d{6}$/.test(body.code)) bad();
    const receipt = checked(await db.rpc('st_card_download', {
      p_actor: user.id, p_session: session, p_card: card!.id,
      p_hash: await otpHash(mobile, body.code, 'card_download', binding),
    }));
    if (!receipt) bad('Invalid or expired card code. Request a new code.');
    // OTP verified and receipt recorded server-side. Only now release the
    // card payload the PDF is rendered from — the client must not be able
    // to produce a download without this round-trip.
    const payload = checked(await caller.from('st_cards')
      .select('id,expires_at,beneficiary_id,st_beneficiaries(full_name,reference,district,state)')
      .eq('id', card!.id).single());
    const relation = payload?.st_beneficiaries;
    const ben = Array.isArray(relation) ? relation[0] : relation;
    if (!payload || !ben) bad('Card details unavailable.');
    return {
      ok: true,
      receipt,
      card: {
        id: payload.id,
        expires_at: payload.expires_at,
        full_name: ben.full_name,
        reference: ben.reference,
        district: ben.district,
        state: ben.state,
      },
    };
  }
  if (role !== 'beneficiary' && !['status','face_run','face_clear'].includes(action)) {
    throw new RequestError(403, 'Only beneficiaries can manage alternative sign-in.');
  }
  if (action === 'face_run' || action === 'face_clear') {
    if (action === 'face_clear') {
      checked(await db.from('st_face_trials').delete().eq('owner_id', user.id));
      await audit(user.id, 'face_history_deleted');
      return { ok: true };
    }
    if (!synthetic) throw new RequestError(503, 'The synthetic face provider is not enabled in this environment.');
    if (body.consent !== 'no-upload-v1' || !['pass','fail'].includes(body.scenario)) bad('Explicit consent and a test scenario are required.');
    await limit(`face:${user.id}`, 6);
    const outcome = body.scenario === 'pass' ? 'synthetic_pass' : 'synthetic_fail';
    const trial = checked(await db.from('st_face_trials').insert({ owner_id: user.id, consent_version: body.consent, outcome }).select('id,outcome,tested_at').single());
    await audit(user.id, 'face_trial', trial!.id);
    return trial;
  }
  if (action === 'status') {
    const keys = checked(await db.from('st_passkeys').select('id,label,created_at,used_at').eq('owner_id', user.id).is('revoked_at', null).order('created_at', { ascending: false }));
    const kit = checked(await db.from('st_recovery_kits').select('id,threshold,share_count,attempts,expires_at,revoked_at,consumed_at').eq('owner_id', user.id).maybeSingle());
    const profile = checked(await db.from('st_profiles').select('mobile,aadhaar_hash').eq('id', user.id).maybeSingle());
    return { keys, kit, synthetic, mobile: profile?.mobile ?? null, aadhaarLinked: Boolean(profile?.aadhaar_hash) };
  }
  if (action === 'mobile_bind_send') {
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) bad('Enter a valid Indian mobile number.');
    await limit(`mobile:${mobile}`, 5);
    return sendMobileOtp(mobile, 'mobile_bind');
  }
  if (action === 'mobile_bind') {
    const mobile = normalizeMobile(body.mobile);
    if (!mobile) bad('Enter a valid Indian mobile number.');
    await limit(`mobile:${mobile}`, 10);
    await verifyMobileOtp(mobile, body.code, 'mobile_bind');
    const owner = checked(await db.from('st_profiles').select('id').eq('mobile', mobile).maybeSingle());
    if (owner && owner.id !== user.id) bad('This mobile number is already linked to another account.');
    checked(await db.from('st_profiles').update({ mobile }).eq('id', user.id).eq('role', 'beneficiary').select('id').single());
    await audit(user.id, 'mobile_linked');
    return { ok: true, mobile };
  }
  if (action === 'mobile_unbind') {
    await requireOtpProof(user, body.mobile, body.code);
    checked(await db.from('st_profiles').update({ mobile: null }).eq('id', user.id).eq('role', 'beneficiary').select('id').single());
    await audit(user.id, 'mobile_unlinked');
    return { ok: true };
  }
  if (action === 'aadhaar_link_send' || action === 'aadhaar_link') {
    if (role !== 'beneficiary') bad('Only beneficiaries can link an Aadhaar number.');
    const profile = checked(await db.from('st_profiles').select('mobile,aadhaar_hash').eq('id', user.id).maybeSingle());
    if (!profile?.mobile) bad('Link a mobile number first, then link your Aadhaar number.');
    await limit(`aadhaar-link:${user.id}`, 5);
    if (action === 'aadhaar_link_send') {
      await sendMobileOtp(profile.mobile, 'aadhaar', user.id);
      return { ok: true, mobileHint: `+91 ••••••${profile.mobile.slice(-4)}` };
    }
    const aadhaar = normalizeAadhaar(body.aadhaar);
    if (!aadhaar || !verhoeffValid(aadhaar)) bad('Please enter a valid 12-digit Aadhaar number.');
    await verifyMobileOtp(profile.mobile, body.code, 'aadhaar', user.id);
    const hash = await aadhaarHash(aadhaar);
    const owner = checked(await db.from('st_profiles').select('id').eq('aadhaar_hash', hash).maybeSingle());
    if (owner && owner.id !== user.id) bad('This Aadhaar number is already linked to another account.');
    checked(await db.from('st_profiles').update({ aadhaar_hash: hash }).eq('id', user.id).eq('role', 'beneficiary').select('id').single());
    await audit(user.id, 'aadhaar_linked');
    return { ok: true };
  }
  if (action === 'register_options' || action === 'recovery_create') await eligible(user.id);
  if (['register_options','recovery_create','recovery_revoke','passkey_revoke'].includes(action)) {
    if (typeof body.password === 'string' && body.password) await requirePassword(user, body.password);
    else await requireOtpProof(user, body.mobile, body.code);
  }
  switch (action) {
    case 'register_options': {
      const keys = checked(await db.from('st_passkeys').select('id').eq('owner_id', user.id).is('revoked_at', null).limit(10));
      if (keys!.length >= 10) bad('Remove an old passkey before adding another.');
      const options = await generateRegistrationOptions({ rpName: 'PM-JAY SecureTrust', rpID: ctx.rpId, userID: enc.encode(user.id), userName: user.email!, attestationType: 'none', timeout: 90000, excludeCredentials: keys!.map(({ id }) => ({ id })), authenticatorSelection: { residentKey: 'required', userVerification: 'required' } });
      return { options, ticket: await ticket('register', options.challenge, user.id) };
    }
    case 'register_finish': {
      const expectedChallenge = await take(body.ticket, 'register', user.id);
      const label = typeof body.label === 'string' ? body.label.trim().slice(0, 50) : '';
      if (!label) bad('Enter a name for this device.');
      let credential;
      try {
        const result = await verifyRegistrationResponse({ response: body.response, expectedChallenge, expectedOrigin: ctx.origin, expectedRPID: ctx.rpId, requireUserVerification: true });
        if (!result.verified || !result.registrationInfo) bad();
        credential = result.registrationInfo!.credential;
      } catch { return bad(); }
      checked(await db.from('st_passkeys').insert({ id: credential.id, owner_id: user.id, counter: credential.counter, label, public_key: encode(credential.publicKey) }));
      await audit(user.id, 'passkey_registered');
      return { ok: true };
    }
    case 'passkey_revoke': {
      if (typeof body.id !== 'string' || !/^[A-Za-z0-9_-]{1,1400}$/.test(body.id)) bad();
      const row = checked(await db.from('st_passkeys').update({ revoked_at: new Date().toISOString() }).eq('owner_id', user.id).eq('id', body.id).is('revoked_at', null).select('id').maybeSingle());
      if (!row) bad('Passkey not found.');
      await audit(user.id, 'passkey_revoked');
      return { ok: true };
    }
    case 'recovery_create': {
      const { threshold, count } = body;
      if (!Number.isInteger(threshold) || !Number.isInteger(count) || threshold < 2 || threshold > count || count > 8) bad('Use 2–8 shares and a threshold no greater than the share count.');
      const id = crypto.randomUUID();
      const secret = crypto.getRandomValues(new Uint8Array(32));
      const shares = await split(secret, count, threshold);
      const digest = await proof(id, secret); secret.fill(0);
      checked(await db.from('st_recovery_kits').upsert({ id, owner_id: user.id, threshold, share_count: count, proof: digest, attempts: 0, expires_at: new Date(Date.now() + 30 * 86400000).toISOString(), consumed_at: null, revoked_at: null }, { onConflict: 'owner_id' }));
      await audit(user.id, 'recovery_created', id);
      return { shares: shares.map((share) => `strec1.${id}.${encode(share)}`) };
    }
    case 'recovery_revoke': {
      const row = checked(await db.from('st_recovery_kits').update({ revoked_at: new Date().toISOString() }).eq('owner_id', user.id).is('revoked_at', null).is('consumed_at', null).select('id').maybeSingle());
      if (row) await audit(user.id, 'recovery_revoked', row.id);
      return { ok: true };
    }
    default: throw new RequestError(404, 'Unknown operation.');
  }
}

Deno.serve(async (req) => {
  const requestOrigin = req.headers.get('Origin');
  const allowedOrigin = requestOrigin && (requestOrigin === configuredOrigin || isLocalhostOrigin(requestOrigin)) ? requestOrigin : '';
  const headers: Record<string,string> = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  if (allowedOrigin) headers['Access-Control-Allow-Origin'] = allowedOrigin;
  const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status, headers });
  if (!allowedOrigin) return json({ error: 'Security features require the configured portal origin.' }, 503);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  try { return json(await handle(await readBody(req), req, originCtx(requestOrigin))); }
  catch (error) {
    if (error instanceof RequestError) return json({ error: error.message }, error.status);
    console.error('[securetrust-security] Security operation failed');
    return json({ error: 'The security service could not complete this request. Try again later.' }, 503);
  }
});
