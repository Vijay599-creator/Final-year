import { expect, test, type APIRequestContext } from '@playwright/test';

const demoPassword = 'BisDemoPassword!';
const familyFilters = new URLSearchParams({
  scheme: 'PMJAY', state: 'Haryana', subScheme: 'PMJAY CHIRAYU EXT (NHM)',
  district: 'Gurugram', criterion: 'FAMILY_ID', query: 'DEMO-FAM-001',
});

async function session(request: APIRequestContext) {
  const response = await request.get('/api/session');
  expect(response.ok()).toBeTruthy();
  return await response.json();
}

async function loginOperator(request: APIRequestContext) {
  const headers = { 'X-CSRF-TOKEN': (await session(request)).csrfToken };
  const start = await request.post('/api/auth/challenges', {
    headers, data: { portal: 'OPERATOR', identifier: 'demo-operator' },
  });
  expect(start.ok()).toBeTruthy();
  const { challengeId, captcha } = await start.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, answer: demoPassword, captcha },
  })).ok()).toBeTruthy();
  return { 'X-CSRF-TOKEN': (await session(request)).csrfToken };
}

test('CSC completes two-stage sign-in, operator e-KYC and assigned family search', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await page.getByRole('link', { name: 'CSC sign-in' }).click();
  await page.getByRole('button', { name: 'Use sample CSC account' }).click();
  await page.getByRole('button', { name: 'Verify account' }).click();
  await page.getByLabel('Demo CSC password').fill(demoPassword);
  await page.getByLabel('Enter CAPTCHA digits').fill(await page.locator('.captcha-value').innerText());
  await page.getByRole('button', { name: 'Continue to BIS verification' }).click();
  await expect(page.getByText('2 of 2 · BIS verification')).toBeVisible();
  expect((await session(page.request)).user).toBeNull();

  const otp = (await page.getByText('Simulated code').innerText()).match(/\d{6}/)![0];
  await page.getByLabel('CSC demo OTP').fill(otp === '000000' ? '000001' : '000000');
  await page.getByLabel('Enter CAPTCHA digits').fill(await page.locator('.captcha-value').innerText());
  await page.getByRole('button', { name: 'Verify CSC OTP' }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');
  expect((await session(page.request)).user).toBeNull();
  await page.getByLabel('CSC demo OTP').fill(otp);
  await page.getByRole('button', { name: 'Verify CSC OTP' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, CSC Demo' })).toBeVisible();
  await expect(page.getByText('Pending', { exact: true })).toBeVisible();
  expect((await page.request.get('/api/operator/families?' + familyFilters)).status()).toBe(403);

  await page.getByRole('button', { name: 'Send demo OTP' }).click();
  await page.getByLabel('Operator e-KYC OTP')
    .fill((await page.getByText('Simulated code').innerText()).match(/\d{6}/)![0]);
  await page.getByRole('button', { name: 'Submit verification' }).click();
  await expect(page.getByText('Verified', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('link', { name: 'Proceed to family search' }).click();
  await page.getByRole('button', { name: 'Use sample family ID' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Asha Demo', exact: true })).toBeVisible();
  await page.getByLabel('Search value').fill('DEMO-FAM-002');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No matching family records.')).toBeVisible();
  expect((await page.request.get('/api/ekyc/members/3')).status()).toBe(404);
  await page.getByRole('link', { name: 'Back to workspace' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
});

test('CSC challenges enforce the portal, stage and browser session', async ({ request, playwright }) => {
  const headers = { 'X-CSRF-TOKEN': (await session(request)).csrfToken };
  expect((await request.post('/api/auth/challenges', {
    headers, data: { portal: 'OPERATOR', identifier: 'demo-csc' },
  })).status()).toBe(400);
  expect((await request.post('/api/auth/challenges', {
    headers, data: { portal: 'CSC', identifier: 'demo-csc', method: 'CSC_OTP' },
  })).status()).toBe(400);
  const first = await (await request.post('/api/auth/challenges', {
    headers, data: { portal: 'CSC', identifier: 'demo-csc' },
  })).json();
  const credentials = { challengeId: first.challengeId, answer: demoPassword, captcha: first.captcha };
  expect((await request.post('/api/auth/verify', { headers, data: credentials })).status()).toBe(400);
  const wrong = { ...credentials, answer: 'IncorrectDemoPassword!' };
  expect((await request.post('/api/auth/csc/continue', { headers, data: wrong })).status()).toBe(401);
  const second = await request.post('/api/auth/csc/continue', { headers, data: credentials });
  expect(second.ok()).toBeTruthy();
  expect((await request.post('/api/auth/csc/continue', { headers, data: credentials })).status()).toBe(400);
  expect((await session(request)).user).toBeNull();

  const other = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:5174' });
  try {
    const otp = await second.json();
    expect((await other.post('/api/auth/verify', {
      headers: { 'X-CSRF-TOKEN': (await session(other)).csrfToken },
      data: { challengeId: otp.challengeId, answer: otp.demoCode, captcha: otp.captcha },
    })).status()).toBe(400);
  } finally {
    await other.dispose();
  }
});

test('operator e-KYC completes once and staff-assisted beneficiary e-KYC requires dual verification',
  async ({ request, playwright }) => {
    const other = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:5174' });
    try {
      expect((await request.get('/api/operator/verification')).status()).toBe(401);
      const [headers, otherHeaders] = await Promise.all([loginOperator(request), loginOperator(other)]);
      const search = '/api/operator/families?' + familyFilters;
      expect((await request.get(search)).status()).toBe(403);
      const beneficiary = '/api/ekyc/members/3';
      expect((await request.get(beneficiary)).status()).toBe(403);
      expect((await request.post('/api/operator/verification/challenge', { data: {} })).status()).toBe(403);
      const issue = async (client: APIRequestContext, auth: Record<string, string>) => {
        const response = await client.post('/api/operator/verification/challenge', { headers: auth, data: {} });
        expect(response.ok()).toBeTruthy();
        return await response.json();
      };
      const submit = (client: APIRequestContext, auth: Record<string, string>, challenge: { challengeId: string; demoCode: string }) =>
        client.post('/api/operator/verification/verify', {
          headers: auth, data: { challengeId: challenge.challengeId, code: challenge.demoCode },
        });
      const stale = await issue(request, headers);
      const [own, second] = await Promise.all([issue(request, headers), issue(other, otherHeaders)]);
      expect((await submit(request, headers, stale)).status()).toBe(400);
      const badCode = { ...own, demoCode: own.demoCode === '000000' ? '000001' : '000000' };
      expect((await submit(request, headers, badCode)).status()).toBe(401);
      const results = await Promise.all([submit(request, headers, own), submit(other, otherHeaders, second)]);
      expect(results.map(response => response.status()).sort()).toEqual([200, 409]);
      expect((await request.get(search)).ok()).toBeTruthy();
      expect((await request.post('/api/operator/verification/challenge', { headers, data: {} })).status()).toBe(409);
      const winning = results[0].ok()
        ? await submit(request, headers, own)
        : await submit(other, otherHeaders, second);
      expect(winning.status()).toBe(400);

      const assisted = await request.post(beneficiary + '/challenge', { headers, data: { method: 'FINGERPRINT' } });
      expect(assisted.status()).toBe(200);
      const { challengeId, operatorCode } = await assisted.json();
      expect(operatorCode).toMatch(/^\d{6}$/);
      expect((await request.post(beneficiary + '/verify', {
        headers, data: { challengeId, confirmSample: true },
      })).status()).toBe(401);
      expect((await request.post(beneficiary + '/verify', {
        headers, data: { challengeId, confirmSample: true, operatorCode },
      })).status()).toBe(204);
      const recorded = await request.post(beneficiary + '/submit', {
        headers, data: { challengeId, pinCode: '122001', consent: true, useSamplePortrait: true },
      });
      expect(recorded.status()).toBe(201);
      expect(await recorded.json()).toMatchObject({ status: 'PENDING_ISA', score: 0, cardReference: null });
    } finally {
      await other.dispose();
    }
  });
