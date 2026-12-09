import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5174';
const switchPath = '/api/session/role';
const demoPassword = 'BisDemoPassword!';

async function session(request: APIRequestContext) {
  const result = await request.get('/api/session');
  expect(result.status()).toBe(200);
  return result.json();
}

async function signIn(request: APIRequestContext, beneficiary = false) {
  const { csrfToken } = await session(request);
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const response = await request.post('/api/auth/challenges', {
    headers, data: beneficiary
      ? { portal: 'BENEFICIARY', identifier: '9000000001' }
      : { portal: 'OPERATOR', identifier: 'demo-multi' },
  });
  expect(response.status()).toBe(200);
  const { challengeId, captcha, demoCode } = await response.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, captcha, answer: beneficiary ? demoCode : demoPassword },
  })).status()).toBe(200);
  return session(request);
}

async function chooseRole(page: Page, role: 'OPERATOR' | 'ISA' | 'AGENCY') {
  await page.getByRole('button', { name: 'Switch role', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Switch role' });
  await modal.getByLabel('Assigned role').selectOption(role);
  await modal.getByRole('button', { name: 'Proceed' }).click();
}

test('assigned-role dialog switches workspaces and retires the previous session and proofs', async ({ page, context, playwright }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await page.getByLabel('Or select a demo account').selectOption('demo-multi');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByLabel('Demo password').fill(demoPassword);
  await page.getByLabel('Enter CAPTCHA digits').fill(await page.locator('.captcha-value').innerText());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Multi-role Demo' })).toBeVisible();
  const original = await session(page.request);
  expect(original.user.role).toBe('OPERATOR');
  expect(original.assignedRoles).toEqual(['AGENCY', 'ISA', 'OPERATOR']);
  const originalHeaders = { 'X-CSRF-TOKEN': original.csrfToken };
  const start = await page.request.post('/api/operator/verification/challenge', { headers: originalHeaders, data: {} });
  expect(start.status()).toBe(200);
  const proof = await start.json();
  const originalCookie = (await context.cookies()).find(cookie => cookie.name === 'BIS_SESSION');
  expect(originalCookie).toBeDefined();

  await page.getByRole('button', { name: 'Switch role', exact: true }).click();
  const modal = page.getByRole('dialog', { name: 'Switch role' });
  await expect(modal.getByText('Current role · PMAM operator', { exact: true })).toBeVisible();
  await expect(modal.getByRole('button', { name: 'Proceed' })).toBeDisabled();
  await expect(modal.getByRole('option', { name: 'PMAM operator (current)' })).toBeDisabled();
  await expect(modal.getByRole('option', { name: 'SHA reviewer' })).toHaveCount(0);
  await modal.getByLabel('Assigned role').selectOption('ISA');
  await page.screenshot({ path: info.outputPath('role-switch-phone.png'), fullPage: true });
  await modal.getByRole('button', { name: 'Cancel' }).click();
  await expect(modal).not.toBeVisible();
  expect((await session(page.request)).user.role).toBe('OPERATOR');

  const retired = await playwright.request.newContext({ baseURL, storageState: await context.storageState() });
  try {
    await chooseRole(page, 'ISA');
    await expect(page.getByRole('heading', { name: 'ISA review workspace' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    const switched = await session(page.request);
    expect(switched.user).toMatchObject({ accountId: original.user.accountId, role: 'ISA' });
    const cookie = (await context.cookies()).find(entry => entry.name === 'BIS_SESSION');
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
    expect(cookie?.value).not.toBe(originalCookie?.value);
    expect((await retired.get('/api/operator/verification')).status()).toBe(401);
    expect((await page.request.get('/api/operator/verification')).status()).toBe(403);
    expect((await page.request.get('/api/review/worklist')).status()).toBe(200);
    expect((await page.request.get('/api/sha/card-actions?scheme=PMJAY&by=FAMILY_ID&query=DEMO-FAM-001')).status()).toBe(403);
    expect((await page.request.post(switchPath, { headers: originalHeaders, data: { role: 'AGENCY' } })).status()).toBe(403);
    expect((await page.request.post(switchPath, {
      headers: { 'X-CSRF-TOKEN': switched.csrfToken }, data: { role: 'SHA' },
    })).status()).toBe(403);
    expect((await session(page.request)).user.role).toBe('ISA');
    await page.reload();
    await expect(page.getByRole('heading', { name: 'ISA review workspace' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('switched-isa-phone.png'), fullPage: true });
  } finally {
    await retired.dispose();
  }

  await chooseRole(page, 'AGENCY');
  await expect(page.getByRole('heading', { name: 'Agency workspace' })).toBeVisible();
  expect((await page.request.get('/api/agency/workspace')).status()).toBe(200);
  expect((await page.request.get('/api/review/worklist')).status()).toBe(403);
  await chooseRole(page, 'OPERATOR');
  await expect(page.getByRole('heading', { name: 'Welcome, Multi-role Demo' })).toBeVisible();
  const restored = await session(page.request);
  expect(restored.user.role).toBe('OPERATOR');
  expect((await page.request.post('/api/operator/verification/verify', {
    headers: { 'X-CSRF-TOKEN': restored.csrfToken }, data: { challengeId: proof.challengeId, code: proof.demoCode },
  })).status()).toBe(400);
});

test('one concurrent role switch wins and the beneficiary session cannot switch roles', async ({ request, playwright }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  try {
    expect((await anonymous.post(switchPath, { data: { role: 'ISA' } })).status()).toBe(403);
    const beneficiary = await signIn(anonymous, true);
    expect(beneficiary.assignedRoles).toEqual(['BENEFICIARY']);
    expect((await anonymous.post(switchPath, {
      headers: { 'X-CSRF-TOKEN': beneficiary.csrfToken }, data: { role: 'ISA' },
    })).status()).toBe(403);
  } finally {
    await anonymous.dispose();
  }

  const original = await signIn(request);
  const headers = { 'X-CSRF-TOKEN': original.csrfToken };
  expect((await request.post(switchPath, { headers, data: { role: 'OPERATOR' } })).status()).toBe(409);
  const other = await playwright.request.newContext({ baseURL, storageState: await request.storageState() });
  try {
    const results = await Promise.all([
      request.post(switchPath, { headers, data: { role: 'ISA' } }),
      other.post(switchPath, { headers, data: { role: 'AGENCY' } }),
    ]);
    expect(results.filter(result => result.status() === 204)).toHaveLength(1);
    const wonIsa = results[0].status() === 204;
    const losing = results[wonIsa ? 1 : 0];
    expect([401, 403]).toContain(losing.status());
    const winner = wonIsa ? request : other;
    expect((await session(winner)).user.role).toBe(wonIsa ? 'ISA' : 'AGENCY');
  } finally {
    await other.dispose();
  }
});
