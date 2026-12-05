import { expect, test } from '@playwright/test';

test('beneficiary OTP sign-in and logout at a phone viewport', async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Verify', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: 'Use sample beneficiary number' }).click();
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeDisabled();

  const hint = await page.getByText('Simulated code').innerText();
  const code = hint.match(/\d{6}/)?.[0];
  expect(code).toBeTruthy();
  const captcha = await page.locator('.captcha-value').innerText();
  await page.getByLabel('Demo OTP').fill(code === '000000' ? '000001' : '000000');
  await page.getByLabel('Enter CAPTCHA digits').fill(captcha);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');

  const initialSession = (await context.cookies()).find(cookie => cookie.name === 'BIS_SESSION');
  await page.getByLabel('Demo OTP').fill(code!);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, Asha Demo' })).toBeVisible();
  expect((await page.request.get('/api/operator/verification')).status()).toBe(403);
  const authenticatedSession = (await context.cookies()).find(cookie => cookie.name === 'BIS_SESSION');
  expect(authenticatedSession).toMatchObject({ httpOnly: true, sameSite: 'Strict' });
  expect(authenticatedSession?.value).not.toBe(initialSession?.value);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Welcome, Asha Demo' })).toBeVisible();
  await page.getByRole('link', { name: 'Search family records' }).click();
  await page.getByRole('button', { name: 'Use sample family ID' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByRole('cell', { name: 'Deepak Demo', exact: true })).toBeVisible();
  await page.getByLabel('Search value').fill('DEMO-FAM-002');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.getByText('No matching family records.')).toBeVisible();
  await page.getByRole('link', { name: 'Back to workspace' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in', exact: true })).toBeVisible();
});

test('operator can authenticate by password and read the FAQ', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await page.getByLabel('Or select a demo account').selectOption('demo-operator');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByLabel('Demo password').fill('BisDemoPassword!');
  await page.getByLabel('Enter CAPTCHA digits').fill(await page.locator('.captcha-value').innerText());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Welcome, PMAM Demo' })).toBeVisible();
  expect((await page.request.get('/api/beneficiary/families')).status()).toBe(403);
  await page.getByRole('link', { name: 'FAQ' }).click();
  await page.getByText('Is the Ayushman card free?', { exact: true }).click();
  await expect(page.getByText(/obtain the card free of charge/)).toBeVisible();
});

test('API requires CSRF and expires a failed challenge', async ({ request }) => {
  const input = { portal: 'BENEFICIARY', identifier: '9000000001' };
  expect((await request.post('/api/auth/challenges', { data: input })).status()).toBe(403);
  const { csrfToken } = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const response = await request.post('/api/auth/challenges', { headers, data: input });
  expect(response.status()).toBe(200);
  const { challengeId, demoCode, captcha } = await response.json();
  const wrongCode = demoCode === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++) {
    const failed = await request.post('/api/auth/verify', { headers, data: { challengeId, answer: wrongCode, captcha } });
    expect(failed.status()).toBe(401);
  }
  const expired = await request.post('/api/auth/verify', { headers, data: { challengeId, answer: demoCode, captcha } });
  expect(expired.status()).toBe(410);
});
