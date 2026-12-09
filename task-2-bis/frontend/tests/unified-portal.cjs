const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { chromium, expect } = require('@playwright/test');
const origin = 'http://localhost:3001';
const bis = origin + '/bis/api';
const password = process.env.BIS_TEST_LINKED_PASSWORD;
if (!password) throw new Error('Set BIS_TEST_LINKED_PASSWORD for the two linked synthetic accounts.');
const screenshots = process.env.BIS_TEST_SCREENSHOTS || mkdtempSync(join(tmpdir(), 'bis-unified-evidence-'));
mkdirSync(screenshots, { recursive: true });

async function session(request) {
  const result = await request.get(bis + '/session');
  assert.equal(result.status(), 200);
  return result.json();
}
async function post(request, path, data) {
  return request.post(bis + path, { headers: { 'X-CSRF-TOKEN': (await session(request)).csrfToken }, data });
}
async function authenticator(page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true,
    hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true,
  } });
}
async function passwordLogin(page, operator) {
  await page.goto(origin);
  if (operator) await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await page.getByText('Use a linked account password', { exact: true }).click();
  await page.getByLabel(operator ? 'Linked staff user ID' : 'Linked mobile number').fill(operator ? 'integration-operator' : '6999999981');
  await page.getByLabel('Account password', { exact: true }).fill(password);
  console.log(operator ? 'Staff password' : 'Beneficiary password');
  await page.getByRole('button', { name: 'Sign in to linked account' }).click();
  await expect(page.getByRole('heading', { name: operator ? 'Welcome, Multi-role Demo' : 'Welcome, Asha Demo' })).toBeVisible().catch(async error => {
    console.log('Login page feedback', await page.getByRole('alert').allTextContents());
    throw error;
  });
  const active = await session(page.request);
  assert.equal(active.user.secureTrust, true);
  assert.equal(Object.hasOwn(active.user, 'secureSession'), false);
}
async function registerPasskey(page, operator) {
  await page.getByRole('link', { name: 'Account security', exact: true }).click();
  await page.getByRole('button', { name: 'Add New Passkey / Security Key' }).click();
  if (operator) await page.getByLabel('Staff account password').fill(password);
  await page.getByRole('button', { name: 'Register Passkey Now' }).click();
  await expect(page.getByText('Passkey registered successfully!')).toBeVisible();
}
async function passkeyLogin(page, operator) {
  await page.goto(origin);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
  if (operator) await page.getByRole('button', { name: 'Operator', exact: true }).click();
  console.log(operator ? 'Staff passkey' : 'Beneficiary passkey');
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click();
  await expect(page.getByRole('heading', { name: operator ? 'Welcome, Multi-role Demo' : 'Welcome, Asha Demo' })).toBeVisible().catch(async error => {
    console.log('Login page feedback', await page.getByRole('alert').allTextContents());
    throw error;
  });
}
async function card(request, id) {
  const path = '/ekyc/members/' + id;
  const view = await (await request.get(bis + path)).json();
  if (view.request) return view.request;
  const proof = await post(request, path + '/challenge', { method: 'IRIS' });
  assert.equal(proof.status(), 200);
  const { challengeId } = await proof.json();
  assert.equal((await post(request, path + '/verify', { challengeId, confirmSample: true })).status(), 204);
  const submitted = await post(request, path + '/submit', { challengeId, pinCode: '122001', consent: true, useSamplePortrait: true });
  assert.equal(submitted.status(), 201);
  return submitted.json();
}

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.BIS_CHROMIUM_PATH });
  try {
    const beneficiary = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await beneficiary.goto(origin);
    await expect(beneficiary.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
    assert.equal(await beneficiary.evaluate(() => document.documentElement.scrollWidth), 390);
    await beneficiary.screenshot({ path: screenshots + '/unified-sign-in-phone.png', fullPage: true });
    await authenticator(beneficiary);
    await passwordLogin(beneficiary, false);
    assert.equal((await beneficiary.request.get(bis + '/operator/verification')).status(), 403);
    await registerPasskey(beneficiary, false);
    await passkeyLogin(beneficiary, false);

    const approved = await card(beneficiary.request, 1);
    const pending = await card(beneficiary.request, 2);
    assert.equal(approved.status, 'AUTO_APPROVED');
    await beneficiary.goto(origin + '/ekyc/members/1');
    await beneficiary.getByRole('button', { name: 'Generate card QR' }).click();
    const image = beneficiary.getByRole('img', { name: 'Signed demonstration card QR' });
    await expect(image).toBeVisible();
    const data = await image.getAttribute('src');
    const buffer = Buffer.from(data.split(',')[1], 'base64');

    const operator = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await authenticator(operator);
    await passwordLogin(operator, true);
    await registerPasskey(operator, true);
    await passkeyLogin(operator, true);
    const verification = await (await operator.request.get(bis + '/operator/verification')).json();
    if (!verification.verifiedAt) {
      const proof = operator.waitForResponse(response => response.url().endsWith('/operator/verification/challenge'));
      await operator.getByRole('button', { name: 'Send demo OTP' }).click();
      await operator.getByLabel('Operator e-KYC OTP').fill((await (await proof).json()).demoCode);
      await operator.getByRole('button', { name: 'Submit verification' }).click();
    }
    await expect(operator.getByRole('button', { name: 'Verify card QR' })).toBeVisible();
    await operator.getByRole('button', { name: 'Verify card QR' }).click();
    const scanner = operator.getByRole('dialog', { name: 'Verify demonstration card QR' });
    await expect(scanner).toBeVisible();
    const upload = scanner.getByLabel('Upload QR image');
    const verify = scanner.getByRole('button', { name: 'Verify and use QR' });
    await upload.setInputFiles({ name: 'demo-card.png', mimeType: 'image/png', buffer });
    await verify.click();
    await expect(scanner.getByText('Demonstration card verified')).toBeVisible();
    await operator.screenshot({ path: screenshots + '/unified-card-verification-phone.png', fullPage: true });
    for (let index = 0; index < 3; index++) {
      await upload.setInputFiles({ name: 'demo-card.png', mimeType: 'image/png', buffer });
      await verify.click();
      await expect(scanner.getByRole('alert')).toContainText('unavailable');
    }
    await scanner.getByRole('button', { name: 'Close QR verification' }).click();
    await operator.getByRole('button', { name: 'Refresh alerts' }).click();
    await expect(operator.getByText('Repeated rejected card scans')).toBeVisible();
    const switchRole = async (role) => {
      await operator.getByRole('button', { name: 'Switch role', exact: true }).click();
      const modal = operator.getByRole('dialog', { name: 'Switch role' });
      await modal.getByLabel('Assigned role').selectOption(role);
      await modal.getByRole('button', { name: 'Proceed' }).click();
    };
    await switchRole('ISA');
    await expect(operator.getByRole('heading', { name: 'ISA review workspace' })).toBeVisible();
    const review = '/review/cases/' + pending.reference;
    if (pending.status === 'PENDING_ISA') {
      assert.equal((await post(operator.request, review + '/decision', {
        decision: 'APPROVE', remarks: 'Unified integration demonstration.', comparedRecords: true, checkedVerification: true,
      })).status(), 200);
    }
    await operator.goto(origin + review);
    const audit = operator.getByRole('region', { name: 'Audit integrity' });
    await expect(audit).toBeVisible();
    await expect.poll(async () => {
      const result = await operator.request.get(bis + review + '/audit');
      const data = await result.json();
      return data.integrity.isValid && data.events.some(event => event.event === 'bis_isa_approved' && event.anchored);
    }, { timeout: 10000 }).toBe(true);
    await audit.getByRole('button', { name: 'Verify audit chain' }).click();
    await expect(audit.getByText('MySQL hash chain verified.')).toBeVisible();
    await operator.screenshot({ path: screenshots + '/unified-review-audit-phone.png', fullPage: true });

    // Save a second context's already active browser session before recovery revokes it.
    await operator.getByRole('link', { name: 'Account security' }).click();
    await operator.getByRole('button', { name: 'Manage account recovery' }).click();
    await operator.getByRole('button', { name: 'Generate five trustee shares' }).click();
    const shareValues = operator.getByText(/^[a-f0-9]{66}$/i);
    await expect(shareValues).toHaveCount(5);
    const shares = await shareValues.allTextContents();
    assert.equal(shares.length, 5);

    const recovery = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await recovery.goto(origin);
    await recovery.getByRole('button', { name: 'Operator', exact: true }).click();
    await recovery.getByRole('button', { name: 'Recover staff account' }).click();
    await recovery.locator('#rec-operator-id').fill('integration-operator');
    for (const index of [1, 2, 3]) await recovery.locator('#share-' + index + '-input').fill(shares[index - 1]);
    await recovery.getByRole('button', { name: 'Execute 3-of-5 Emergency Recovery' }).click();
    await expect(recovery.getByRole('heading', { name: 'Welcome, Multi-role Demo' })).toBeVisible();
    assert.equal((await session(recovery.request)).user.secureTrust, true);
    assert.equal((await session(operator.request)).user, null);
    console.log('Unified Chromium journey passed for linked role/password/passkeys, scoped verification, replay alerts, anchored case review, and Shamir session revocation.');
  } finally {
    await browser.close();
  }
}
run().catch(error => {
  console.error(error.message.replace(/[a-f0-9]{66,}/gi, '[redacted]'));
  process.exitCode = 1;
});
