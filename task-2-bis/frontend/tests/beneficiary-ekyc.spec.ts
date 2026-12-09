import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext } from '@playwright/test';

async function login(request: APIRequestContext) {
  const session = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': session.csrfToken };
  const start = await request.post('/api/auth/challenges', {
    headers, data: { portal: 'BENEFICIARY', identifier: '9000000001' },
  });
  expect(start.ok()).toBeTruthy();
  const { challengeId, demoCode, captcha } = await start.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, answer: demoCode, captcha },
  })).ok()).toBeTruthy();
  return { 'X-CSRF-TOKEN': (await (await request.get('/api/session')).json()).csrfToken };
}

test('a beneficiary auto-approves e-KYC, downloads a demo card and shares its preview', async ({ page, browser }, info) => {
  const headers = await login(page.request);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/beneficiary/search');
  await page.getByRole('button', { name: 'Use sample family ID' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('link', { name: 'Open e-KYC for Asha Demo' }).click();
  await page.getByRole('button', { name: 'Start identity check' }).click();
  const identityCode = (await page.getByText('Simulated identity code').innerText()).match(/\d{6}/)![0];
  await page.getByLabel('Identity OTP').fill(identityCode === '000000' ? '000001' : '000000');
  await page.getByRole('button', { name: 'Verify identity', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('incorrect');
  await page.getByLabel('Identity OTP').fill(identityCode);
  await page.getByRole('button', { name: 'Verify identity', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Review beneficiary details' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit e-KYC' })).toBeDisabled();
  await page.getByLabel('Demo PIN code').fill('122001');
  await page.getByLabel('Use the sample portrait').check();
  await page.getByLabel('I consent to this demo e-KYC submission.').check();
  await page.getByRole('button', { name: 'Submit e-KYC' }).click();
  await expect(page.getByRole('heading', { name: 'Auto-approved' })).toBeVisible();
  await expect(page.getByText('100%', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Demonstration card' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  await page.screenshot({ path: info.outputPath('beneficiary-card-phone.png'), fullPage: true });

  const proofPromise = page.waitForResponse(response => response.url().endsWith('/card/challenge'));
  await page.getByRole('button', { name: 'Get download code' }).click();
  const proof = await (await proofPromise).json();
  await page.getByLabel('Download OTP').fill(proof.demoCode);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download demo PDF' }).click();
  const generated = await downloading;
  expect(generated.suggestedFilename()).toBe('bis-demo-card.pdf');
  const pdfPath = info.outputPath('bis-demo-card.pdf');
  await generated.saveAs(pdfPath);
  expect((await readFile(pdfPath)).subarray(0, 5).toString()).toBe('%PDF-');
  expect((await page.request.post('/api/ekyc/members/1/card/download', {
    headers, data: { challengeId: proof.challengeId, code: proof.demoCode },
  })).status()).toBe(400);
  const history = page.getByRole('list', { name: 'Recent PDF downloads' });
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await page.reload();
  await expect(history.getByRole('listitem')).toHaveCount(1);
  await expect(history.getByRole('listitem')).toContainText('IST');
  expect((await page.request.post('/api/ekyc/members/1/card/share', { data: {} })).status()).toBe(403);
  expect((await page.request.post('/api/ekyc/members/3/card/share', { headers, data: {} })).status()).toBe(404);
  expect((await page.request.get('/api/ekyc/members/3/card/downloads')).status()).toBe(404);

  const recipient = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    await page.getByRole('button', { name: 'Create share link' }).click();
    const shareLink = page.getByRole('textbox', { name: 'Share link', exact: true });
    const url = new URL(await shareLink.inputValue());
    expect(url.pathname).toBe('/shared-card');
    expect(url.search).toBe('');
    expect(url.hash).toMatch(/^#[a-zA-Z0-9_-]{43}$/);
    const apiUrl = new URL('/api/shared-card', url).href;
    const anonymous = await recipient.request.get(apiUrl, { headers: { 'X-Demo-Card-Share': url.hash.slice(1) } });
    expect(anonymous.status()).toBe(200);
    expect(anonymous.headers()['cache-control']).toContain('no-store');
    expect(Object.keys(await anonymous.json()).sort()).toEqual(['expiresAt', 'issuedAt', 'name', 'reference']);
    expect((await recipient.request.get(apiUrl)).status()).toBe(404);
    expect((await recipient.request.get(new URL('/api/ekyc/members/1/card/downloads', url).href)).status()).toBe(401);
    const shared = await recipient.newPage();
    await shared.goto(url.href);
    await expect(shared.getByRole('heading', { name: 'Shared demonstration card' })).toBeVisible();
    await expect(shared.getByText('Asha Demo')).toBeVisible();
    await expect(shared.getByText('Synthetic record · No health benefit entitlement')).toBeVisible();
    await expect(shared.getByRole('button', { name: 'Download demo PDF' })).toHaveCount(0);
    expect(await shared.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await shared.screenshot({ path: info.outputPath('shared-card-phone.png'), fullPage: true });

    await page.getByRole('button', { name: 'Replace share link' }).click();
    await expect(shareLink).not.toHaveValue(url.href);
    await shared.reload();
    await expect(shared.getByRole('status')).toContainText('link is unavailable');
    await shared.goto(await shareLink.inputValue());
    await expect(shared.getByText('Asha Demo')).toBeVisible();
    await expect(history.getByRole('listitem')).toHaveCount(1);
  } finally {
    await recipient.close();
  }
});

test('an 80% boundary score queues at ISA and concurrent submissions create one case', async ({ page, playwright }, info) => {
  const other = await playwright.request.newContext({ baseURL: 'http://127.0.0.1:5174' });
  const request = page.request;
  const endpoint = '/api/ekyc/members/2';
  try {
    expect((await request.get(endpoint)).status()).toBe(401);
    const [headers, otherHeaders] = await Promise.all([login(request), login(other)]);
    expect((await request.get('/api/ekyc/members/3')).status()).toBe(404);
    const start = async (client: APIRequestContext, auth: Record<string, string>) => {
      const response = await client.post(endpoint + '/challenge', { headers: auth, data: { method: 'IRIS' } });
      expect(response.ok()).toBeTruthy();
      const { challengeId } = await response.json();
      return challengeId as string;
    };
    const [proof, otherProof] = await Promise.all([start(request, headers), start(other, otherHeaders)]);
    const submission = { challengeId: proof, pinCode: '122001', consent: true, useSamplePortrait: true };
    expect((await request.post(endpoint + '/submit', { headers, data: submission })).status()).toBe(409);
    expect((await other.post(endpoint + '/verify', {
      headers: otherHeaders, data: { challengeId: proof, confirmSample: true },
    })).status()).toBe(400);
    const verify = (client: APIRequestContext, auth: Record<string, string>, challengeId: string) =>
      client.post(endpoint + '/verify', { headers: auth, data: { challengeId, confirmSample: true } });
    expect((await verify(request, headers, proof)).status()).toBe(204);
    expect((await verify(other, otherHeaders, otherProof)).status()).toBe(204);
    expect((await request.post(endpoint + '/submit', {
      headers, data: { ...submission, consent: false },
    })).status()).toBe(400);

    const results = await Promise.all([
      request.post(endpoint + '/submit', { headers, data: submission }),
      other.post(endpoint + '/submit', { headers: otherHeaders, data: { ...submission, challengeId: otherProof } }),
    ]);
    expect(results.map(result => result.status()).sort()).toEqual([201, 409]);
    const recorded = await results.find(result => result.ok())!.json();
    expect(recorded).toMatchObject({ status: 'PENDING_ISA', score: 80, autoApprovalThreshold: 80, cardReference: null });
    expect((await request.post(endpoint + '/card/challenge', { headers, data: {} })).status()).toBe(409);
    await page.goto('/ekyc/members/2');
    await expect(page.getByRole('heading', { name: 'Pending ISA review' })).toBeVisible();
    await expect(page.getByText(recorded.reference, { exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('beneficiary-pending-review.png'), fullPage: true });
  } finally {
    await other.dispose();
  }
});
