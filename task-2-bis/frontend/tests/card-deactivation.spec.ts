import { expect, test, type APIRequestContext } from '@playwright/test';
import { todayInIndia } from '../src/fulfillment';

const baseURL = 'http://127.0.0.1:5174';
const actions = '/api/sha/card-actions';
const family = actions + '?scheme=PMJAY&by=FAMILY_ID&query=DEMO-FAM-001';
type Actor = 'demo-sha' | 'demo-isa' | 'demo-agency' | 'beneficiary';
type Headers = Record<string, string>;
type Card = { reference: string; memberName: string; status: string; deactivation: { identityDisposition: string | null } | null };

async function login(request: APIRequestContext, actor: Actor) {
  const { csrfToken } = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const beneficiary = actor === 'beneficiary';
  const challenge = await request.post('/api/auth/challenges', {
    headers, data: { portal: beneficiary ? 'BENEFICIARY' : 'OPERATOR', identifier: beneficiary ? '9000000001' : actor },
  });
  expect(challenge.status()).toBe(200);
  const { challengeId, captcha, demoCode } = await challenge.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, captcha, answer: beneficiary ? demoCode : 'BisDemoPassword!' },
  })).status()).toBe(200);
  return { 'X-CSRF-TOKEN': (await (await request.get('/api/session')).json()).csrfToken };
}

async function cards(request: APIRequestContext) {
  const response = await request.get(family);
  expect(response.status()).toBe(200);
  return await response.json() as Card[];
}

function deactivate(request: APIRequestContext, headers: Headers, references: string[], reason: string) {
  return request.post(actions + '/deactivate', {
    headers, data: { cards: references, reason, remarks: 'Reviewed the synthetic record.', confirmed: true },
  });
}

async function issueCard(request: APIRequestContext, headers: Headers, member: number) {
  const path = '/api/ekyc/members/' + member;
  const challenge = await request.post(path + '/challenge', { headers, data: { method: 'FACE' } });
  expect(challenge.status()).toBe(200);
  const { challengeId } = await challenge.json();
  expect((await request.post(path + '/verify', { headers, data: { challengeId, confirmSample: true } })).status()).toBe(204);
  const submitted = await request.post(path + '/submit', {
    headers, data: { challengeId, pinCode: '122001', consent: true, useSamplePortrait: true },
  });
  expect(submitted.status()).toBe(201);
  const outcome = await submitted.json();
  expect(outcome).toMatchObject({ status: 'AUTO_APPROVED', cardReference: expect.any(String) });
  return outcome.cardReference as string;
}

test.describe.configure({ mode: 'serial' });

test('SHA confirms bulk deactivation and outstanding card proofs fail after it', async ({ page, playwright }, info) => {
  const isa = await playwright.request.newContext({ baseURL });
  const agency = await playwright.request.newContext({ baseURL });
  const beneficiary = await playwright.request.newContext({ baseURL });
  try {
    const [headers, isaHeaders, agencyHeaders, beneficiaryHeaders] = await Promise.all([
      login(page.request, 'demo-sha'), login(isa, 'demo-isa'), login(agency, 'demo-agency'), login(beneficiary, 'beneficiary'),
    ]);
    const issued = await cards(page.request);
    expect(issued.map(card => card.memberName).sort()).toEqual(['Asha Demo', 'Nisha Demo', 'Ravi Demo']);
    const a = issued.find(card => card.memberName === 'Asha Demo')!;
    const r = issued.find(card => card.memberName === 'Ravi Demo')!;
    const selected = [a.reference, r.reference];
    expect((await isa.get(family)).status()).toBe(403);
    expect((await deactivate(isa, isaHeaders, selected, 'IMPERSONATION')).status()).toBe(403);
    expect((await page.request.post(actions + '/deactivate', {
      headers, data: { cards: selected, reason: 'IMPERSONATION', remarks: 'Demo review.', confirmed: false },
    })).status()).toBe(400);
    const lookup = await page.request.get(actions + '?scheme=PMJAY&by=IDENTITY&query=SYN-LINK-001');
    expect(await lookup.json()).toMatchObject([{ reference: a.reference }]);
    const pdfPath = '/api/ekyc/members/1/card';
    const pdfProof = await beneficiary.post(pdfPath + '/challenge', { headers: beneficiaryHeaders, data: {} });
    expect(pdfProof.status()).toBe(200);
    const pdf = await pdfProof.json();
    const share = await beneficiary.post(pdfPath + '/share', { headers: beneficiaryHeaders, data: {} });
    expect(share.status()).toBe(201);
    const { token } = await share.json();
    const shareHeaders = { 'X-Demo-Card-Share': token };
    expect((await beneficiary.get('/api/shared-card', { headers: shareHeaders })).status()).toBe(200);
    const recordedDownloads = await (await beneficiary.get(pdfPath + '/downloads')).json();
    expect(recordedDownloads).toHaveLength(1);
    const deliveryPath = '/api/agency/delivery/' + r.reference;
    const deliveryProof = await agency.post(deliveryPath + '/challenge', { headers: agencyHeaders, data: { method: 'OTP' } });
    expect(deliveryProof.status()).toBe(200);
    const issuedOtp = await deliveryProof.json();

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('link', { name: 'Card actions' }).click();
    await expect(page.getByRole('heading', { name: 'Card actions', exact: true })).toBeVisible();
    await page.getByLabel('Search value').fill('DEMO-FAM-001');
    await page.getByRole('button', { name: 'Search cards', exact: true }).click();
    await page.getByLabel('Select all active cards').check();
    await page.getByLabel('Select card for Nisha Demo').uncheck();
    await expect(page.getByRole('button', { name: 'Review deactivation' })).toBeDisabled();
    await expect(page.getByLabel('Deactivation reason').locator('option')).toHaveCount(6);
    await page.getByLabel('Deactivation reason').selectOption('IMPERSONATION');
    await page.getByLabel('Deactivation remarks').fill('Verified the synthetic scenario and selected two cards.');
    await page.getByRole('button', { name: 'Review deactivation' }).click();
    const dialog = page.getByRole('dialog', { name: 'Deactivate 2 demo cards?' });
    await expect(dialog).toBeVisible();
    await page.screenshot({ path: info.outputPath('sha-card-confirmation-phone.png'), fullPage: true });
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).not.toBeVisible();
    expect((await cards(page.request)).every(card => card.status === 'ACTIVE')).toBeTruthy();
    await page.getByRole('button', { name: 'Review deactivation' }).click();
    await dialog.getByRole('button', { name: 'Deactivate selected cards' }).click();
    await expect(page.getByText('2 demo cards deactivated.', { exact: true })).toBeVisible();
    await expect(page.getByText('Synthetic identity retained', { exact: true })).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: info.outputPath('sha-card-deactivation-phone.png'), fullPage: true });

    expect((await beneficiary.post(pdfPath + '/download', {
      headers: beneficiaryHeaders, data: { challengeId: pdf.challengeId, code: pdf.demoCode },
    })).status()).toBe(409);
    expect((await beneficiary.post(pdfPath + '/challenge', { headers: beneficiaryHeaders, data: {} })).status()).toBe(409);
    expect((await beneficiary.post(pdfPath + '/share', { headers: beneficiaryHeaders, data: {} })).status()).toBe(409);
    expect((await beneficiary.get('/api/shared-card', { headers: shareHeaders })).status()).toBe(404);
    expect(await (await beneficiary.get(pdfPath + '/downloads')).json()).toEqual(recordedDownloads);
    expect((await agency.post(deliveryPath + '/complete', { headers: agencyHeaders, data: {
      challengeId: issuedOtp.challengeId, receiverCode: issuedOtp.demoCode, staffCode: issuedOtp.staffCode,
    } })).status()).toBe(409);
    const status = await (await beneficiary.get('/api/ekyc/members/1')).json();
    expect(status.request).toMatchObject({ status: 'AUTO_APPROVED', cardStatus: 'DEACTIVATED', cardReference: null });
    const history = await (await agency.get(deliveryPath)).json();
    expect(history.canDeliver).toBe(false);
    expect(history.history.map((event: { type: string }) => event.type)).toEqual(['PRINT_QUEUED', 'PRINTED', 'HANDED_OVER', 'DEACTIVATED']);
  } finally {
    await Promise.all([isa.dispose(), agency.dispose(), beneficiary.dispose()]);
  }
});

test('an invalid member of a bulk action rolls back every change and two SHA sessions cannot deactivate twice',
  async ({ request, playwright }) => {
    const other = await playwright.request.newContext({ baseURL });
    try {
      const [headers, otherHeaders] = await Promise.all([login(request, 'demo-sha'), login(other, 'demo-sha')]);
      const issued = await cards(request);
      const n = issued.find(card => card.memberName === 'Nisha Demo')!;
      const a = issued.find(card => card.memberName === 'Asha Demo')!;
      expect((await deactivate(request, headers, [n.reference, a.reference], 'DECEASED')).status()).toBe(409);
      expect((await cards(request)).find(card => card.reference === n.reference)?.status).toBe('ACTIVE');
      const results = await Promise.all([
        deactivate(request, headers, [n.reference], 'DECEASED'),
        deactivate(other, otherHeaders, [n.reference], 'DECEASED'),
      ]);
      expect(results.map(result => result.status()).sort()).toEqual([200, 409]);
      const recorded = await request.get(actions + '?scheme=PMJAY&by=CARD_REFERENCE&query=' + n.reference);
      expect(await recorded.json()).toMatchObject([{
        reference: n.reference, status: 'DEACTIVATED', deactivation: { identityDisposition: 'LOCKED', reviewer: 'SHA Demo' },
      }]);
    } finally {
      await other.dispose();
    }
  });

test('mixed print batches can complete for their active cards after deactivation', async ({ request, playwright }) => {
  const beneficiary = await playwright.request.newContext({ baseURL });
  const agency = await playwright.request.newContext({ baseURL });
  try {
    const [headers, beneficiaryHeaders, agencyHeaders] = await Promise.all([
      login(request, 'demo-sha'), login(beneficiary, 'beneficiary'), login(agency, 'demo-agency'),
    ]);
    const removed = await issueCard(beneficiary, beneficiaryHeaders, 7);
    const remaining = await issueCard(beneficiary, beneficiaryHeaders, 8);
    const queued = await agency.post('/api/agency/printing-batches', { headers: agencyHeaders, data: { cards: [removed, remaining] } });
    expect(queued.status()).toBe(201);
    const { reference: batch } = await queued.json();
    expect((await deactivate(request, headers, [removed], 'DUPLICATE_RECORD')).status()).toBe(200);
    const downloaded = await agency.get('/api/agency/printing-batches/' + batch + '/export');
    expect(downloaded.status()).toBe(200);
    const csv = await downloaded.text();
    expect(csv).toContain('Kabir Demo');
    expect(csv).not.toContain('Leela Demo');
    const day = todayInIndia();
    expect((await agency.post('/api/agency/printing-batches/' + batch + '/printed', {
      headers: agencyHeaders, data: { printedOn: day },
    })).status()).toBe(204);
    const inactive = await (await agency.get('/api/agency/delivery/' + removed)).json();
    expect(inactive.history.map((event: { type: string }) => event.type)).toEqual(['PRINT_QUEUED', 'DEACTIVATED']);
    const handover = { agentReference: 'DEMO-AGENT-02', handedOverOn: day };
    expect((await agency.post('/api/agency/handover-batches', {
      headers: agencyHeaders, data: { ...handover, cards: [removed, remaining] },
    })).status()).toBe(409);
    expect((await agency.post('/api/agency/handover-batches', {
      headers: agencyHeaders, data: { ...handover, cards: [remaining] },
    })).status()).toBe(201);
  } finally {
    await Promise.all([beneficiary.dispose(), agency.dispose()]);
  }
});
