'use strict';

const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');

test('single-use QR issuance and verification through Express and MySQL', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { account, db, post, request } = await startMysqlTestApp(t);
  const beneficiaryName = `Synthetic Beneficiary ${randomUUID()}`;
  const beneficiary = await account('beneficiary', beneficiaryName);
  const otherBeneficiary = await account('beneficiary');
  const operator = await account('hospital_operator');
  const otherOperator = await account('hospital_operator');
  const admin = await account('admin');
  const auditor = await account('auditor');
  const issue = (actor = beneficiary) => post('/qr/issue', undefined, actor?.token);
  const verify = (qrPayload, actor = operator) => post('/qr/verify', { qrPayload }, actor?.token);
  const revoke = (tokenId, actor) => request('DELETE', `/qr/revoke/${tokenId}`, undefined, actor.token);

  async function issued() {
    const response = await issue();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    return response.json();
  }

  async function expectCode(response, status, code) {
    assert.equal(response.status, status);
    assert.equal((await response.json()).code, code);
  }

  await t.test('a dedicated signing key is required', async () => {
    const key = process.env.QR_HMAC_SECRET;
    delete process.env.QR_HMAC_SECRET;
    try {
      assert.equal((await issue()).status, 503);
      const [[row]] = await db.execute('SELECT COUNT(*) AS total FROM qr_tokens WHERE user_id = ?', [beneficiary.id]);
      assert.equal(row.total, 0);
    } finally {
      process.env.QR_HMAC_SECRET = key;
    }
  });

  await t.test('role gates and full signature checks preserve the unused token', async () => {
    const token = await issued();
    const payload = JSON.parse(token.rawPayload);
    assert.deepEqual(Object.keys(payload).sort(), ['exp', 'scheme', 'sig', 't']);
    assert.match(payload.sig, /^[a-f0-9]{64}$/);
    assert.ok(token.qrDataUrl.startsWith('data:image/png;base64,'));

    await expectCode(await issue(operator), 403, 'FORBIDDEN');
    await expectCode(await verify(token.rawPayload, null), 401, 'AUTH_REQUIRED');
    await expectCode(await verify(token.rawPayload, auditor), 403, 'FORBIDDEN');
    await expectCode(await verify({ ...payload, sig: 'invalid' }), 400, 'INVALID_QR_FORMAT');
    await expectCode(await verify({ ...payload, sig: '0'.repeat(64) }), 400, 'SIGNATURE_MISMATCH');
    await expectCode(await verify({ ...payload, exp: payload.exp + 60000 }), 400, 'SIGNATURE_MISMATCH');

    const [[row]] = await db.execute(
      `SELECT COUNT(*) AS total FROM qr_verifications qv
       JOIN qr_tokens qt ON qt.id = qv.qr_token_id WHERE qt.token_id = ?`,
      [token.tokenId]
    );
    assert.equal(row.total, 0);
  });

  await t.test('concurrent replacement leaves one current QR and concurrent scans consume it once', async () => {
    const tokens = await Promise.all([issued(), issued(), issued()]);
    const [current] = await db.execute(
      `SELECT token_id FROM qr_tokens WHERE user_id = ? AND revoked_at IS NULL
       AND expires_at > CURRENT_TIMESTAMP`,
      [beneficiary.id]
    );
    assert.equal(current.length, 1);
    const active = tokens.find(({ tokenId }) => tokenId === current[0].token_id);
    for (const old of tokens.filter(({ tokenId }) => tokenId !== active.tokenId)) {
      await expectCode(await verify(old.rawPayload), 403, 'TOKEN_REVOKED');
    }

    const scans = await Promise.all([verify(active.rawPayload), verify(active.rawPayload), verify(active.rawPayload)]);
    assert.deepEqual(scans.map(({ status }) => status).sort(), [200, 409, 409]);
    const result = await scans.find(({ ok }) => ok).json();
    assert.deepEqual(result.beneficiary, { fullName: beneficiaryName, state: 'MH', status: 'active' });
    for (const scan of scans.filter(({ ok }) => !ok)) await expectCode(scan, 409, 'QR_ALREADY_USED');

    const [records] = await db.execute(
      `SELECT qv.id, qv.operator_id FROM qr_verifications qv
       JOIN qr_tokens qt ON qt.id = qv.qr_token_id WHERE qt.token_id = ?`,
      [active.tokenId]
    );
    assert.deepEqual(records.map(({ id, operator_id }) => [id, operator_id]), [[result.verificationId, operator.id]]);

    const own = await request('GET', '/operator/dashboard', undefined, operator.token);
    assert.equal((await own.json()).stats.qrVerificationsToday, 1);

    const lookup = `/operator/search-beneficiary?query=${encodeURIComponent(beneficiaryName)}`;
    for (const [actor, expected] of [[operator, 1], [otherOperator, 0]]) {
      const response = await request('GET', lookup, undefined, actor.token);
      assert.equal(response.status, 200);
      const { results } = await response.json();
      assert.equal(results.length, expected);
      if (expected) assert.deepEqual(Object.keys(results[0]).sort(), ['full_name', 'id', 'state_code', 'status']);
    }

    const literalWildcard = `/operator/search-beneficiary?query=${encodeURIComponent(beneficiaryName + '%')}`;
    const literalResults = await request('GET', literalWildcard, undefined, operator.token);
    assert.equal(literalResults.status, 200);
    assert.deepEqual((await literalResults.json()).results, []);

    await issued();
    await expectCode(await verify(active.rawPayload), 409, 'QR_ALREADY_USED');

    await db.execute('UPDATE qr_verifications SET verified_at = CURRENT_DATE() - INTERVAL 1 SECOND WHERE id = ?', [
      result.verificationId,
    ]);
    const yesterday = await request('GET', lookup, undefined, operator.token);
    assert.equal(yesterday.status, 200);
    assert.deepEqual((await yesterday.json()).results, []);
  });

  await t.test('only the owner or an active administrator can revoke a QR', async () => {
    const token = await issued();
    await expectCode(await revoke(token.tokenId, otherBeneficiary), 404, 'TOKEN_NOT_FOUND');
    await expectCode(await revoke(token.tokenId, operator), 403, 'FORBIDDEN');
    assert.equal((await revoke(token.tokenId, admin)).status, 200);
    await expectCode(await verify(token.rawPayload), 403, 'TOKEN_REVOKED');

    const ownerToken = await issued();
    assert.equal((await revoke(ownerToken.tokenId, beneficiary)).status, 200);
    await expectCode(await verify(ownerToken.rawPayload), 403, 'TOKEN_REVOKED');
  });

  await t.test('an expired QR and suspended staff account fail closed', async () => {
    const realNow = Date.now;
    let expired;
    Date.now = () => realNow() - 301000;
    try {
      expired = await issued();
    } finally {
      Date.now = realNow;
    }
    await expectCode(await verify(expired.rawPayload), 410, 'QR_EXPIRED');

    const live = await issued();
    await db.execute("UPDATE users SET status = 'suspended' WHERE id = ?", [otherOperator.id]);
    await expectCode(await verify(live.rawPayload, otherOperator), 403, 'ACCOUNT_INACTIVE');
    assert.equal((await verify(live.rawPayload)).status, 200);
  });
});
