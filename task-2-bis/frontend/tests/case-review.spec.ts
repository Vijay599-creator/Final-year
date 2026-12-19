import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5174';
const demoPassword = 'BisDemoPassword!';
const checklist = { comparedRecords: true, checkedVerification: true };

async function login(request: APIRequestContext, reviewer?: 'isa' | 'sha') {
  const { csrfToken } = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const start = await request.post('/api/auth/challenges', {
    headers,
    data: reviewer
      ? { portal: 'OPERATOR', identifier: 'demo-' + reviewer }
      : { portal: 'BENEFICIARY', identifier: '9000000001' },
  });
  expect(start.status()).toBe(200);
  const { challengeId, demoCode, captcha } = await start.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, answer: reviewer ? demoPassword : demoCode, captcha },
  })).status()).toBe(200);
  return { 'X-CSRF-TOKEN': (await (await request.get('/api/session')).json()).csrfToken };
}

async function fileCase(request: APIRequestContext, memberId: number) {
  const headers = await login(request);
  const prefix = '/api/ekyc/members/' + memberId;
  const start = await request.post(prefix + '/challenge', { headers, data: { method: 'FACE' } });
  expect(start.status()).toBe(200);
  const { challengeId } = await start.json();
  expect((await request.post(prefix + '/verify', {
    headers, data: { challengeId, confirmSample: true },
  })).status()).toBe(204);
  const submission = await request.post(prefix + '/submit', {
    headers, data: { challengeId, pinCode: '122001', consent: true, useSamplePortrait: true },
  });
  expect(submission.status()).toBe(201);
  const data = await submission.json();
  expect(data).toMatchObject({ status: 'PENDING_ISA', score: 80, cardReference: null });
  return { headers, reference: data.reference as string, prefix };
}

async function fillDecision(page: Page, decision: string, remarks: string) {
  await page.getByLabel('I compared the source and verified sample.').check();
  await page.getByLabel('I reviewed the submitted verification details.').check();
  await page.getByLabel('Decision', { exact: true }).selectOption(decision);
  await page.getByLabel('Review remarks').fill(remarks);
}

test('ISA reviews an assigned case and issues a downloadable card', async ({ page, request }, info) => {
  const filed = await fileCase(request, 4);
  expect((await request.get('/api/review/cases/' + filed.reference)).status()).toBe(403);
  await page.goto('/');
  await page.getByRole('button', { name: 'Operator', exact: true }).click();
  await page.getByLabel('Or select a demo account').selectOption('demo-isa');
  await page.getByRole('button', { name: 'Verify', exact: true }).click();
  await page.getByLabel('Demo password').fill(demoPassword);
  await page.getByLabel('Enter CAPTCHA code').fill(await page.locator('.captcha-value').innerText());
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'ISA review workspace' })).toBeVisible();
  await page.getByLabel('Search by').selectOption('FAMILY_ID');
  await page.getByLabel('Search value').fill('DEMO-FAM-001');
  await page.getByRole('button', { name: 'Search', exact: true }).click();
  await page.getByRole('link', { name: /Nisha Demo/ }).click();
  await expect(page.getByRole('heading', { name: 'Source and e-KYC comparison' })).toBeVisible();
  await expect(page.getByRole('cell', { name: '1983' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit decision' })).toBeDisabled();
  await page.screenshot({ path: info.outputPath('isa-case-review.png'), fullPage: true });
  const remarks = 'The synthetic source and year difference were reviewed.';
  await fillDecision(page, 'APPROVE', remarks);
  await page.getByRole('button', { name: 'Submit decision' }).click();
  await expect(page.getByText('Review decision saved.', { exact: true })).toBeVisible();
  await expect(page.getByText('Approved by ISA', { exact: true })).toBeVisible();
  await expect(page.getByText(remarks, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Demo card · active', { exact: true })).toBeVisible();
  const result = await (await request.get(filed.prefix)).json();
  expect(result.request).toMatchObject({ status: 'ISA_APPROVED', cardReference: expect.any(String) });
  const proof = await (await request.post(filed.prefix + '/card/challenge', { headers: filed.headers, data: {} })).json();
  const pdf = await request.post(filed.prefix + '/card/download', {
    headers: filed.headers, data: { challengeId: proof.challengeId, code: proof.demoCode },
  });
  expect(pdf.status()).toBe(200);
  expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-');
});

test('SHA can approve only after ISA referral and concurrent approval issues one card', async ({ request, playwright }) => {
  const isa = await playwright.request.newContext({ baseURL });
  const sha = await playwright.request.newContext({ baseURL });
  const other = await playwright.request.newContext({ baseURL });
  try {
    const [filed, isaHeaders, shaHeaders, otherHeaders] = await Promise.all([
      fileCase(request, 5), login(isa, 'isa'), login(sha, 'sha'), login(other, 'sha'),
    ]);
    const endpoint = '/api/review/cases/' + filed.reference;
    const lookup = '/api/review/worklist?by=REFERENCE_ID&query=' + filed.reference;
    const approval = { ...checklist, decision: 'APPROVE', remarks: 'Reviewed the synthetic case and approved.' };
    expect(await (await sha.get(lookup)).json()).toEqual([]);
    expect((await sha.post(endpoint + '/decision', { headers: shaHeaders, data: approval })).status()).toBe(409);
    expect((await isa.post(endpoint + '/decision', { data: approval })).status()).toBe(403);
    expect((await isa.post(endpoint + '/decision', {
      headers: isaHeaders, data: { ...approval, checkedVerification: false },
    })).status()).toBe(400);
    expect((await isa.post(endpoint + '/decision', {
      headers: isaHeaders, data: { ...approval, decision: 'REJECT' },
    })).status()).toBe(400);
    const referral = await isa.post(endpoint + '/decision', {
      headers: isaHeaders, data: { ...checklist, decision: 'RECOMMEND_REJECTION', remarks: 'Birth year needs SHA review.' },
    });
    expect(referral.status()).toBe(200);
    expect((await referral.json()).details.summary.status).toBe('PENDING_SHA');
    expect(await (await isa.get(lookup)).json()).toEqual([]);
    expect(await (await sha.get(lookup)).json()).toMatchObject([{ reference: filed.reference, status: 'PENDING_SHA' }]);
    expect((await request.post(filed.prefix + '/card/challenge', { headers: filed.headers, data: {} })).status()).toBe(409);

    const results = await Promise.all([
      sha.post(endpoint + '/decision', { headers: shaHeaders, data: approval }),
      other.post(endpoint + '/decision', { headers: otherHeaders, data: approval }),
    ]);
    expect(results.map(response => response.status()).sort()).toEqual([200, 409]);
    const view = await (await sha.get(endpoint)).json();
    expect(view.details.summary.status).toBe('SHA_APPROVED');
    expect(view.details.cardStatus).toBe('ACTIVE');
    expect(view.availableDecisions).toEqual([]);
    expect(view.history.map((event: { type: string }) => event.type)).toEqual(['EKYC_SUBMITTED', 'ISA_REFERRED', 'SHA_APPROVED']);
    expect(await (await sha.get(lookup)).json()).toEqual([]);
    expect((await (await request.get(filed.prefix)).json()).request).toMatchObject({
      status: 'SHA_APPROVED', cardReference: view.details.cardReference,
    });
  } finally {
    await Promise.all([isa.dispose(), sha.dispose(), other.dispose()]);
  }
});

test('SHA can find a referred case by synthetic identity and record a final rejection', async ({ page, request, playwright }, info) => {
  const isa = await playwright.request.newContext({ baseURL });
  try {
    const [filed, isaHeaders] = await Promise.all([fileCase(request, 6), login(isa, 'isa'), login(page.request, 'sha')]);
    const referral = await isa.post('/api/review/cases/' + filed.reference + '/decision', {
      headers: isaHeaders, data: { ...checklist, decision: 'RECOMMEND_REJECTION', remarks: 'Review the sample identity mismatch.' },
    });
    expect(referral.status()).toBe(200);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'SHA review workspace' })).toBeVisible();
    await page.getByRole('link', { name: 'Card status', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Card status', exact: true })).toBeVisible();
    await page.getByLabel('Search by').selectOption('IDENTITY');
    await page.getByLabel('Search value').fill('DEMO-ID-006');
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    const referred = page.getByRole('link', { name: /Meera Demo/ });
    await expect(referred).toContainText('Pending SHA review');
    await referred.click();
    await expect(page.getByText('Review the sample identity mismatch.', { exact: true })).toBeVisible();
    const remarks = 'The sample discrepancy was confirmed at SHA review.';
    await fillDecision(page, 'REJECT', remarks);
    await page.getByRole('button', { name: 'Submit decision' }).click();
    await expect(page.getByText('Rejected by SHA', { exact: true })).toBeVisible();
    await expect(page.getByText(remarks, { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: info.outputPath('sha-rejection-phone.png'), fullPage: true });
    const view = await (await request.get(filed.prefix)).json();
    expect(view.request).toMatchObject({ status: 'REJECTED', cardReference: null });
    expect((await request.post(filed.prefix + '/card/challenge', { headers: filed.headers, data: {} })).status()).toBe(409);
  } finally {
    await isa.dispose();
  }
});
