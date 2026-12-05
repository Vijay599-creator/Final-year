'use strict';

const assert = require('node:assert/strict');
const { createHash, randomUUID, webcrypto } = require('node:crypto');
const { test } = require('node:test');
const { startMysqlTestApp } = require('./helpers/mysqlApp');
const testPasskey = require('./helpers/testPasskey');

const shamir = import('../../frontend/src/services/shamir.js');
const protectedFiles = import('../../frontend/src/services/protectedFile.js');

test('any three of five distinct trustee shares reconstruct the enrolled key', async () => {
  const { createRecoveryEnrollment, combineShares } = await shamir;
  const { shares, commitment } = await createRecoveryEnrollment(webcrypto);
  const encoded = shares.map(({ shareHex }) => shareHex);
  assert.equal(encoded.length, 5);

  for (let i = 0; i < encoded.length - 2; i++) {
    for (let j = i + 1; j < encoded.length - 1; j++) {
      for (let k = j + 1; k < encoded.length; k++) {
        const key = combineShares([encoded[i], encoded[j], encoded[k]]);
        const digest = createHash('sha256').update(Buffer.from(key, 'hex')).digest('hex');
        assert.equal(digest, commitment);
      }
    }
  }

  assert.throws(() => combineShares(encoded.slice(0, 2)), /three distinct/);
  assert.throws(() => combineShares([encoded[0], encoded[0], encoded[1]]), /three distinct/);
  assert.throws(() => combineShares([encoded[0], encoded[1], '0000']), /hexadecimal/);
});

test('protected files decrypt only with the matching shares and authenticated context', async () => {
  const { createRecoveryEnrollment, combineShares } = await shamir;
  const { openRecoveryFile, recoveryProof, proofCommitment } = await protectedFiles;
  const userId = randomUUID();
  const file = Object.assign(new Blob(['synthetic recovery document']), { name: 'recovery.txt' });
  const enrolled = await createRecoveryEnrollment(webcrypto, { file, userId });
  const shares = enrolled.shares.slice(0, 3).map(({ shareHex }) => shareHex);
  const secret = combineShares(shares);
  const proof = await recoveryProof(secret, true, webcrypto);
  assert.notEqual(proof, secret);
  assert.equal(await proofCommitment(proof, webcrypto), enrolled.commitment);

  const restored = await openRecoveryFile(enrolled.protectedFile, secret, userId, enrolled.commitment, webcrypto);
  assert.equal(restored.name, 'recovery.txt');
  assert.equal(Buffer.from(restored.contents).toString(), 'synthetic recovery document');
  await assert.rejects(openRecoveryFile(enrolled.protectedFile, proof, userId, enrolled.commitment, webcrypto));
  await assert.rejects(openRecoveryFile(enrolled.protectedFile, secret, randomUUID(), enrolled.commitment, webcrypto));
  const damaged = Buffer.from(enrolled.protectedFile, 'base64url');
  damaged[damaged.length - 1] ^= 1;
  await assert.rejects(openRecoveryFile(damaged.toString('base64url'), secret, userId, enrolled.commitment, webcrypto));
  assert.throws(() => combineShares([shares[0], shares[1], shares[2].slice(4)]), /same recovery enrollment/);
});

test('registration and recovery authorization through Express and MySQL', {
  skip: process.env.PMJAY_TEST_MYSQL !== '1',
}, async (t) => {
  const { account, db, newSession, post, request } = await startMysqlTestApp(t);
  const { createRecoveryEnrollment, combineShares } = await shamir;

  async function newEnrollment(account) {
    const { commitment, shares } = await createRecoveryEnrollment(webcrypto);
    const response = await post('/recovery/enroll', await proof(account, commitment), account.token);
    assert.equal(response.status, 201);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.deepEqual(await response.json(), { validForDays: 90 });
    const recoveryKey = combineShares(shares.slice(0, 3).map(({ shareHex }) => shareHex));
    return { commitment, recoveryKey };
  }

  const operator = await account('hospital_operator');
  const admin = await account('admin');
  operator.assertion = await testPasskey(db, operator.id);
  admin.assertion = await testPasskey(db, admin.id);

  async function proof(account, commitment, userVerified = true, protectedFile) {
    const protectedDigest = protectedFile && createHash('sha256').update(protectedFile).digest('hex');
    const response = await post('/recovery/enroll/options', { commitment, protectedDigest }, account.token);
    assert.equal(response.status, 200);
    const { options, sessionKey } = await response.json();
    assert.equal(options.userVerification, 'required');
    return { commitment, sessionKey, credential: account.assertion(options, userVerified), protectedFile };
  }

  await t.test('public registration allows only beneficiaries', async () => {
    const payload = { fullName: 'Synthetic Beneficiary', username: `test-${randomUUID()}` };
    const disallowed = await post('/auth/register', { ...payload, role: 'admin' });
    assert.equal(disallowed.status, 422);
    await disallowed.json();

    const created = await post('/auth/register', payload);
    assert.equal(created.status, 201);
    const { user } = await created.json();
    assert.equal(user.role, 'beneficiary');
    const [[persisted]] = await db.execute('SELECT role FROM users WHERE id = ?', [user.id]);
    assert.equal(persisted.role, 'beneficiary');
  });

  await t.test('enrollment requires an authorized session for the same account', async () => {
    const { commitment } = await createRecoveryEnrollment(webcrypto);
    const anonymous = await post('/recovery/enroll', { commitment });
    assert.equal(anonymous.status, 401);
    await anonymous.json();

    const crossAccount = await post('/recovery/enroll', { commitment, operatorId: admin.id }, operator.token);
    assert.equal(crossAccount.status, 422);
    await crossAccount.json();
  });

  await t.test('fresh user verification is bound to one session and commitment', async () => {
    const staff = await account('hospital_operator');
    const { commitment } = await createRecoveryEnrollment(webcrypto);
    assert.equal((await post('/recovery/enroll/options', { commitment }, staff.token)).status, 409);
    staff.assertion = await testPasskey(db, staff.id);
    assert.equal((await post('/recovery/enroll', { commitment }, staff.token)).status, 401);
    const withoutUv = await proof(staff, commitment, false);
    assert.equal((await post('/recovery/enroll', withoutUv, staff.token)).status, 401);

    const verified = await proof(staff, commitment);
    const otherCommitment = (await createRecoveryEnrollment(webcrypto)).commitment;
    assert.equal((await post('/recovery/enroll', { ...verified, commitment: otherCommitment }, staff.token)).status, 401);
    assert.equal((await post('/recovery/enroll', verified, await newSession(staff.id, 'hospital_operator'))).status, 401);
    const results = await Promise.all([
      post('/recovery/enroll', verified, staff.token),
      post('/recovery/enroll', verified, staff.token),
    ]);
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 401]);
  });

  await t.test('only the matching account can consume its current enrollment, exactly once', async () => {
    const operatorEnrollment = await newEnrollment(operator);
    await newEnrollment(admin);
    const wrongAccount = await post('/recovery/recover', {
      recoveryKey: operatorEnrollment.recoveryKey,
      operatorIdentifier: admin.username,
    });
    assert.equal(wrongAccount.status, 401);
    const rejection = await wrongAccount.json();
    const missingAccount = await post('/recovery/recover', {
      recoveryKey: operatorEnrollment.recoveryKey,
      operatorIdentifier: `unknown-${randomUUID()}`,
    });
    assert.equal(missingAccount.status, 401);
    assert.deepEqual(await missingAccount.json(), rejection);

    const payload = {
      recoveryKey: operatorEnrollment.recoveryKey,
      operatorIdentifier: operator.username,
    };
    const attempts = await Promise.all(Array.from({ length: 3 }, () => post('/recovery/recover', payload)));
    assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 401, 401]);
    const success = attempts.find(({ ok }) => ok);
    const body = await success.json();
    assert.deepEqual(Object.keys(body).sort(), ['message', 'success', 'user']);
    assert.equal(body.user.id, operator.id);
    for (const response of attempts.filter(({ ok }) => !ok)) {
      assert.deepEqual(await response.json(), rejection);
    }

    const cookie = success.headers.get('set-cookie');
    assert.match(cookie, /pmjay_session=[^;]+;.*?HttpOnly/i);
    const sessionCookie = cookie.match(/pmjay_session=[^;]+/)[0];
    const session = await request('GET', '/auth/session', undefined, null, { Cookie: sessionCookie });
    assert.equal(session.status, 200);
    assert.equal((await session.json()).user.id, operator.id);
    assert.equal((await request('GET', '/auth/session', undefined, operator.token)).status, 401);

    const currentOperator = { ...operator, token: sessionCookie.slice('pmjay_session='.length) };
    const rejectedReenrollment = await post(
      '/recovery/enroll', await proof(currentOperator, operatorEnrollment.commitment), currentOperator.token
    );
    assert.equal(rejectedReenrollment.status, 409);
    await rejectedReenrollment.json();

    const [[consumed]] = await db.execute(
      'SELECT consumed_at FROM recovery_enrollments WHERE user_id = ?',
      [operator.id]
    );
    assert.ok(consumed.consumed_at);
    const [[event]] = await db.execute(
      "SELECT COUNT(*) AS total FROM emergency_recovery_events WHERE operator_id = ? AND status = 'completed'",
      [operator.id]
    );
    assert.equal(event.total, 1);
    const [[anchored]] = await db.execute(
      `SELECT b.digest_version FROM emergency_recovery_events r
       JOIN audit_log e ON e.user_id = r.operator_id AND e.event_type = 'shamir_recovery_completed'
         AND JSON_UNQUOTE(JSON_EXTRACT(e.details, '$.recoveryEventId')) = r.id
       JOIN audit_blocks b ON b.event_id = e.id WHERE r.operator_id = ? AND r.status = 'completed'`,
      [operator.id]
    );
    assert.equal(anchored?.digest_version, 2);
    const [[refresh]] = await db.execute(
      'SELECT COUNT(*) AS total FROM refresh_tokens WHERE user_id = ?',
      [operator.id]
    );
    assert.equal(refresh.total, 2);
  });

  await t.test('a failed audit commit rolls back recovery and permits a clean retry', async () => {
    const staff = await account('hospital_operator');
    staff.assertion = await testPasskey(db, staff.id);
    const { recoveryKey } = await newEnrollment(staff);
    const ledger = require('../services/blockchainAuditService');
    const append = ledger.appendAuditEvent;
    const payload = { operatorIdentifier: staff.username, recoveryKey };
    ledger.appendAuditEvent = async (connection, event) => {
      await append(connection, event);
      if (event.userId === staff.id && event.eventType === 'shamir_recovery_completed') {
        throw Object.assign(new Error('Simulated audit persistence failure.'), { statusCode: 503 });
      }
    };
    try {
      const failed = await post('/recovery/recover', payload);
      assert.equal(failed.status, 503);
      assert.equal(failed.headers.has('set-cookie'), false);
    } finally {
      ledger.appendAuditEvent = append;
    }

    const [[state]] = await db.execute(
      `SELECT consumed_at,
         (SELECT COUNT(*) FROM refresh_tokens WHERE user_id = ?) AS sessions,
         (SELECT COUNT(*) FROM audit_log WHERE user_id = ? AND event_type = 'shamir_recovery_completed') AS events
       FROM recovery_enrollments WHERE user_id = ?`,
      [staff.id, staff.id, staff.id]
    );
    assert.deepEqual(state, { consumed_at: null, sessions: 1, events: 0 });
    assert.equal((await post('/recovery/recover', payload)).status, 200);
  });

  await t.test('replacement and expired enrollments reject their old keys', async () => {
    const oldEnrollment = await newEnrollment(admin);
    const currentEnrollment = await newEnrollment(admin);
    const recoverAdmin = (recoveryKey) => post('/recovery/recover', {
      recoveryKey,
      operatorIdentifier: admin.username,
    });

    const revoked = await recoverAdmin(oldEnrollment.recoveryKey);
    assert.equal(revoked.status, 401);
    await revoked.json();
    await db.execute(
      'UPDATE recovery_enrollments SET expires_at = UTC_TIMESTAMP(6) WHERE user_id = ? AND revoked_at IS NULL',
      [admin.id]
    );
    const expired = await recoverAdmin(currentEnrollment.recoveryKey);
    assert.equal(expired.status, 401);
    await expired.json();
  });

  await t.test('encrypted recovery files are scoped to the verified enrollment and owner', async () => {
    const { openRecoveryFile, recoveryProof } = await protectedFiles;
    const staff = await account('hospital_operator');
    staff.assertion = await testPasskey(db, staff.id);
    const file = Object.assign(new Blob(['synthetic bytes']), { name: 'fixture.txt' });
    const { protectedFile, commitment, shares } = await createRecoveryEnrollment(webcrypto, { file, userId: staff.id });
    const enrollment = await proof(staff, commitment, true, protectedFile);
    assert.equal((await post('/recovery/enroll', { ...enrollment, protectedFile: undefined }, staff.token)).status, 401);
    assert.equal((await post('/recovery/enroll', enrollment, staff.token)).status, 201);
    assert.equal((await post('/recovery/protected-file', { commitment }, staff.token)).status, 404);
    const replacement = await createRecoveryEnrollment(webcrypto);
    assert.equal((await post('/recovery/enroll', await proof(staff, replacement.commitment), staff.token)).status, 409);

    const secret = combineShares(shares.slice(0, 3).map(({ shareHex }) => shareHex));
    const recoveryKey = await recoveryProof(secret, true, webcrypto);
    const response = await post('/recovery/recover', { operatorIdentifier: staff.username, recoveryKey });
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.protectedFile, protectedFile);
    const opened = await openRecoveryFile(data.protectedFile, secret, data.user.id, commitment, webcrypto);
    assert.equal(Buffer.from(opened.contents).toString(), 'synthetic bytes');

    assert.equal((await post('/recovery/protected-file', { commitment }, admin.token)).status, 404);
    const recoveredSession = response.headers.get('set-cookie').match(/pmjay_session=[^;]+/)[0];
    const retry = await request('POST', '/recovery/protected-file', { commitment }, null, { Cookie: recoveredSession });
    assert.equal((await retry.json()).protectedFile, protectedFile);
    const [[stored]] = await db.execute('SELECT envelope FROM recovery_files WHERE user_id = ?', [staff.id]);
    assert.equal(stored.envelope.toString('base64url'), protectedFile);
  });
});
