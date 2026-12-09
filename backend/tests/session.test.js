'use strict';

const assert = require('node:assert/strict');
const { randomInt, randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');

function cookiesFrom(response) {
  const header = response.headers.get('set-cookie');
  return {
    access: header.match(/pmjay_session=([^;,]+)/)[1],
    refresh: header.match(/refreshToken=([0-9a-f]{96})/)[1],
  };
}

test('cookie sessions, refresh rotation, logout and OTP through Express and MySQL', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { account, db, request, post } = await startMysqlTestApp(t);

  await t.test('operator lookup is case-insensitive and lockout starts on the tenth failure', async () => {
    const auth = require('../services/authService');
    const operator = await account('hospital_operator');
    assert.equal((await auth.findOperatorByIdentifier(operator.username.toUpperCase())).id, operator.id);
    await db.execute('UPDATE users SET failed_login_count = 8 WHERE id = ?', [operator.id]);
    await auth.recordFailedLogin(operator.id);
    const ninth = await auth.findOperatorByIdentifier(operator.username);
    assert.equal(ninth.failed_login_count, 9);
    assert.equal(ninth.locked_until, null);
    await auth.recordFailedLogin(operator.id);
    const tenth = await auth.findOperatorByIdentifier(operator.username);
    assert.equal(tenth.failed_login_count, 10);
    assert.equal(auth.isAccountLocked(tenth), true);
  });

  await t.test('browser session mode omits tokens and concurrent refresh has one winner', async () => {
    const mode = { 'X-Session-Mode': 'cookie' };
    const created = await request('POST', '/auth/register', {
      fullName: 'Synthetic Cookie Session', username: 'cookie-test-' + randomUUID(),
    }, null, mode);
    assert.equal(created.status, 201);
    const { user, accessToken } = await created.json();
    assert.equal(accessToken, undefined);
    const initial = cookiesFrom(created);
    const access = (token) => ({ Cookie: 'pmjay_session=' + token });
    const refresh = (token) => ({ ...mode, Cookie: 'refreshToken=' + token });

    const browserSession = await request('GET', '/auth/session', undefined, null, access(initial.access));
    assert.equal((await browserSession.json()).user.id, user.id);
    const attempts = await Promise.all([
      request('POST', '/auth/refresh', {}, null, refresh(initial.refresh)),
      request('POST', '/auth/refresh', {}, null, refresh(initial.refresh)),
    ]);
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 401]);
    const success = attempts.find(({ ok }) => ok);
    assert.deepEqual(await success.json(), {});
    const updated = cookiesFrom(success);
    assert.notEqual(updated.refresh, initial.refresh);
    assert.equal(attempts.find(({ ok }) => !ok).headers.has('set-cookie'), false);

    const loggedOut = await request('POST', '/auth/logout', {}, null, access(updated.access));
    assert.equal(loggedOut.status, 200);
    for (const token of [initial.access, updated.access]) {
      assert.equal((await request('GET', '/auth/session', undefined, token)).status, 401);
    }
    assert.equal((await request('POST', '/auth/refresh', {}, null, refresh(updated.refresh))).status, 401);
  });

  await t.test('unconfigured SMS fails closed and OTP verification consumes one challenge', async () => {
    const user = await account('beneficiary');
    const phone = String(randomInt(7800000000, 7899999999));
    await db.execute('UPDATE users SET phone = ? WHERE id = ?', [phone, user.id]);
    process.env.MSG91_AUTH_KEY = '';
    process.env.MSG91_TEMPLATE_ID = '';
    assert.equal((await post('/auth/otp/request', { phone })).status, 503);
    const [[before]] = await db.execute('SELECT COUNT(*) AS total FROM otp_challenges WHERE user_id = ?', [user.id]);
    assert.equal(before.total, 0);

    const otpService = require('../services/otpService');
    const { code } = await otpService.createOtp(user.id);
    const checks = await Promise.all([
      post('/auth/otp/verify', { phone, otp: code }),
      post('/auth/otp/verify', { phone, otp: code }),
    ]);
    assert.deepEqual(checks.map(({ status }) => status).sort(), [200, 401]);
    const signedIn = await checks.find(({ ok }) => ok).json();
    assert.equal(typeof signedIn.accessToken, 'string');
    assert.equal((await request('GET', '/auth/session', undefined, signedIn.accessToken)).status, 200);
  });

  await t.test('beneficiary profile returns recorded data and signals unavailable claims', async () => {
    const beneficiary = await account('beneficiary', 'Synthetic Beneficiary Profile');
    const profile = await request('GET', '/beneficiary/profile', undefined, beneficiary.token);
    const details = await profile.json();
    assert.equal(details.profile.full_name, 'Synthetic Beneficiary Profile');
    assert.equal(details.coverage, null);
    const claims = await request('GET', '/beneficiary/claims', undefined, beneficiary.token);
    assert.deepEqual(await claims.json(), { claims: [], availability: 'not_connected' });
  });

  await t.test('beneficiary password sign-in supports formatted numbers and excludes staff accounts', async () => {
    const bcrypt = require('bcryptjs');
    const beneficiary = await account('beneficiary');
    const staff = await account('hospital_operator');
    const phone = String(randomInt(8100000000, 8199999999));
    const staffPhone = String(randomInt(8200000000, 8299999999));
    const password = randomUUID() + 'M!7';
    const hash = await bcrypt.hash(password, 12);
    await db.execute('UPDATE users SET phone = ?, password_hash = ? WHERE id = ?', ['+91' + phone, hash, beneficiary.id]);
    await db.execute('UPDATE users SET phone = ?, password_hash = ? WHERE id = ?', [staffPhone, hash, staff.id]);
    const accepted = await request('POST', '/auth/beneficiary/password', { phone: '+91 ' + phone, password },
      null, { 'X-Session-Mode': 'cookie' });
    assert.equal(accepted.status, 200);
    assert.deepEqual(Object.keys(await accepted.json()), ['user']);
    assert.equal((await post('/auth/register', { fullName: 'Synthetic Duplicate', phone })).status, 409);
    assert.equal((await post('/auth/beneficiary/password', { phone: staffPhone, password })).status, 401);
    assert.equal((await post('/auth/beneficiary/password', { phone, password: 'incorrect test password' })).status, 401);
  });

  await t.test('configured OTP delivery sends the same code that the portal verifies', async () => {
    const user = await account('beneficiary');
    const phone = String(randomInt(8300000000, 8399999999));
    await db.execute('UPDATE users SET phone = ? WHERE id = ?', ['91' + phone, user.id]);
    process.env.MSG91_AUTH_KEY = 'synthetic-test-auth';
    process.env.MSG91_TEMPLATE_ID = 'synthetic-test-template';
    const fetch = global.fetch;
    let code;
    global.fetch = async (url, options) => {
      if (url instanceof URL && url.hostname === 'control.msg91.com') {
        assert.equal(url.pathname, '/api/v5/otp');
        assert.equal(url.searchParams.get('mobile'), '91' + phone);
        assert.equal(url.searchParams.get('template_id'), 'synthetic-test-template');
        assert.equal(url.searchParams.has('authkey'), false);
        assert.equal(options.headers.authkey, 'synthetic-test-auth');
        assert.equal(options.method, 'POST');
        code = url.searchParams.get('otp');
        return Response.json({ type: 'success' });
      }
      return fetch(url, options);
    };
    try {
      const accepted = await post('/auth/otp/request', { phone: '+91 ' + phone });
      assert.equal(accepted.status, 200);
      assert.match(code, /^\d{6}$/);
      const verified = await post('/auth/otp/verify', { phone, otp: code });
      assert.equal(verified.status, 200);
      assert.equal((await verified.json()).user.id, user.id);
    } finally {
      global.fetch = fetch;
      delete process.env.MSG91_AUTH_KEY;
      delete process.env.MSG91_TEMPLATE_ID;
    }
  });

  await t.test('OTP cooldown, failed-attempt limit, expiry and request-rate cap are enforced', async () => {
    const otp = require('../services/otpService');
    const owner = await account('beneficiary');
    const other = await account('beneficiary');
    const phone = String(randomInt(8400000000, 8499999999));
    await db.execute('UPDATE users SET phone = ? WHERE id = ?', [phone, owner.id]);

    const requests = await Promise.all([otp.createOtp(owner.id), otp.createOtp(owner.id)]);
    assert.equal(requests.filter(Boolean).length, 1);
    const challenge = requests.find(Boolean);
    assert.equal((await otp.verifyOtp(other.id, challenge.code)).valid, false);
    const incorrectCode = challenge.code === '000000' ? '999999' : '000000';
    for (let attempt = 0; attempt < 5; attempt++) {
      assert.equal((await post('/auth/otp/verify', { phone, otp: incorrectCode })).status, 401);
    }
    assert.equal((await post('/auth/otp/verify', { phone, otp: challenge.code })).status, 401);
    const [[locked]] = await db.execute('SELECT failed_attempts, used_at FROM otp_challenges WHERE id = ?', [challenge.id]);
    assert.equal(locked.failed_attempts, 5);
    assert.ok(locked.used_at);

    await db.execute('UPDATE otp_challenges SET created_at = NOW() - INTERVAL 61 SECOND WHERE id = ?', [challenge.id]);
    const expiring = await otp.createOtp(owner.id);
    assert.ok(expiring);
    await db.execute('UPDATE otp_challenges SET expires_at = NOW() WHERE id = ?', [expiring.id]);
    assert.equal((await post('/auth/otp/verify', { phone, otp: expiring.code })).status, 401);

    assert.equal((await post('/auth/otp/request', { phone: 'invalid number' })).status, 422);
    assert.equal((await post('/auth/otp/request', { phone })).status, 429);
  });

  await t.test('passkey sign-in checks the origin and selected portal', async () => {
    const beneficiary = await account('beneficiary');
    const assertPasskey = await require('./helpers/testPasskey')(db, beneficiary.id);
    const otherOrigin = await request('POST', '/webauthn/authenticate/options', {}, null, {
      Origin: 'http://localhost:3000',
    });
    assert.equal(otherOrigin.status, 503);
    assert.equal((await otherOrigin.json()).code, 'PASSKEY_ORIGIN_UNAVAILABLE');

    const badAttempt = await post('/webauthn/authenticate/verify', {
      sessionKey: '0'.repeat(64), credential: { id: 'unknown' }, accountType: 'beneficiary',
    });
    assert.equal(badAttempt.status, 401);
    assert.equal((await badAttempt.json()).code, 'PASSKEY_SIGN_IN_FAILED');

    async function signIn(accountType) {
      const response = await post('/webauthn/authenticate/options', {});
      assert.equal(response.status, 200);
      const { options, sessionKey } = await response.json();
      return post('/webauthn/authenticate/verify', {
        sessionKey, accountType, credential: assertPasskey(options),
      });
    }
    const wrongPortal = await signIn('staff');
    assert.equal(wrongPortal.status, 401);
    assert.equal((await wrongPortal.json()).code, 'PASSKEY_PORTAL_MISMATCH');
    const correct = await signIn('beneficiary');
    assert.equal(correct.status, 200);
    assert.equal((await correct.json()).user.id, beneficiary.id);
  });

  await t.test('passkey challenges enforce account binding, expiry, user verification and single-use', async () => {
    const owner = await account('beneficiary');
    const other = await account('beneficiary');
    const assertion = await require('./helpers/testPasskey')(db, owner.id);
    async function options(userId) {
      const response = await post('/webauthn/authenticate/options', { userId });
      assert.equal(response.status, 200);
      const data = await response.json();
      assert.equal(data.options.userVerification, 'required');
      return data;
    }
    function signIn(sessionKey, credential) {
      return post('/webauthn/authenticate/verify', { sessionKey, credential, accountType: 'beneficiary' });
    }

    const wrongOwner = await options(other.id);
    assert.equal((await signIn(wrongOwner.sessionKey, assertion(wrongOwner.options))).status, 401);
    const expired = await options(owner.id);
    await db.execute('UPDATE webauthn_challenges SET expires_at = NOW() WHERE session_key = ?', [expired.sessionKey]);
    assert.equal((await signIn(expired.sessionKey, assertion(expired.options))).status, 401);

    const current = await options(owner.id);
    assert.equal((await signIn(current.sessionKey, assertion(current.options, false))).status, 401);
    assert.equal((await signIn(current.sessionKey, assertion({ ...current.options, challenge: 'wrong' }))).status, 401);
    const signed = assertion(current.options);
    const attempts = await Promise.all([signIn(current.sessionKey, signed), signIn(current.sessionKey, signed)]);
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 401]);
    const [[sessions]] = await db.execute('SELECT COUNT(*) AS total FROM refresh_tokens WHERE user_id = ?', [owner.id]);
    assert.equal(sessions.total, 2); // The fixture session and one passkey session.

    const revoked = await options(owner.id);
    await db.execute("UPDATE webauthn_credentials SET status = 'revoked' WHERE user_id = ?", [owner.id]);
    assert.equal((await signIn(revoked.sessionKey, assertion(revoked.options))).status, 401);
  });
});
