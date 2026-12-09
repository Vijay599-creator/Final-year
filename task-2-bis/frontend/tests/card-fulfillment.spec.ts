import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext } from '@playwright/test';
import { todayInIndia } from '../src/fulfillment';

const baseURL = 'http://127.0.0.1:5174';
const familyQuery = '/api/operator/families?scheme=PMJAY&state=Haryana&subScheme=PMJAY+CHIRAYU+EXT+%28NHM%29&district=Gurugram&criterion=FAMILY_ID&query=DEMO-FAM-001';
const demoPassword = 'BisDemoPassword!';
type Headers = Record<string, string>;
type IssuedProof = { challengeId: string; demoCode: string | null; staffCode: string };

async function login(request: APIRequestContext, identifier: 'demo-agency' | 'demo-operator') {
  const { csrfToken } = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const start = await request.post('/api/auth/challenges', { headers, data: { portal: 'OPERATOR', identifier } });
  expect(start.status()).toBe(200);
  const { challengeId, captcha } = await start.json();
  expect((await request.post('/api/auth/verify', {
    headers, data: { challengeId, answer: demoPassword, captcha },
  })).status()).toBe(200);
  return { 'X-CSRF-TOKEN': (await (await request.get('/api/session')).json()).csrfToken };
}

async function issue(client: APIRequestContext, headers: Headers, path: string, method: string) {
  const response = await client.post(path + '/challenge', { headers, data: { method } });
  expect(response.status()).toBe(200);
  return await response.json() as IssuedProof;
}

function confirm(client: APIRequestContext, headers: Headers, path: string, proof: IssuedProof) {
  return client.post(path + '/complete', { headers, data: {
    challengeId: proof.challengeId, receiverCode: proof.demoCode, staffCode: proof.staffCode, confirmSample: true,
  } });
}

test.describe.configure({ mode: 'serial' });

test('operator records desk delivery with receiver and staff OTPs', async ({ page, playwright }, info) => {
  const other = await playwright.request.newContext({ baseURL });
  try {
    const [headers, otherHeaders] = await Promise.all([login(page.request, 'demo-operator'), login(other, 'demo-operator')]);
    const family = await (await page.request.get(familyQuery)).json();
    const member = family[0].members.find((item: { name: string }) => item.name === 'Asha Demo');
    const path = '/api/operator/delivery/' + member.cardReference;
    expect((await page.request.get('/api/agency/workspace')).status()).toBe(403);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/operator/families');
    await page.getByRole('button', { name: 'Use sample family ID' }).click();
    await page.getByRole('button', { name: 'Search', exact: true }).click();
    await page.getByRole('link', { name: 'Open demo delivery for Asha Demo' }).click();
    await expect(page.getByText('SYN-LINK-001', { exact: true })).toBeVisible();
    const issuing = page.waitForResponse(response => response.url().endsWith('/challenge') && response.url().includes('/delivery/'));
    await page.getByRole('button', { name: 'Start receipt verification' }).click();
    const proof: IssuedProof = await (await issuing).json();
    expect((await confirm(other, otherHeaders, path, proof)).status()).toBe(400);
    await page.getByLabel('Receiver OTP', { exact: true }).fill(proof.demoCode!);
    await page.getByLabel('Staff OTP').fill(proof.staffCode === '000000' ? '000001' : '000000');
    await page.getByRole('button', { name: 'Confirm delivery' }).click();
    await expect(page.getByRole('alert')).toContainText('incorrect');
    await page.getByLabel('Staff OTP').fill(proof.staffCode);
    await page.getByRole('button', { name: 'Confirm delivery' }).click();
    await expect(page.getByText('Demo card delivery recorded.', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Delivered', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: info.outputPath('desk-delivery-phone.png'), fullPage: true });
    expect((await confirm(page.request, headers, path, proof)).status()).toBe(400);
    expect((await page.request.post(path + '/challenge', { headers, data: { method: 'OTP' } })).status()).toBe(409);
    const record = await (await page.request.get('/api/ekyc/members/1')).json();
    expect(record.request.cardReference).toBe(member.cardReference);
  } finally {
    await other.dispose();
  }
});

test('agency queues two cards, exports CSV, records printing and hands the batch to an agent', async ({ page, playwright }, info) => {
  const operator = await playwright.request.newContext({ baseURL });
  try {
    const [headers, operatorHeaders] = await Promise.all([login(page.request, 'demo-agency'), login(operator, 'demo-operator')]);
    const cards = (await (await page.request.get('/api/agency/workspace')).json()).cards;
    const ready = cards.filter((card: { status: string }) => card.status === 'READY');
    expect(ready.map((card: { memberName: string }) => card.memberName).sort()).toEqual(['Nisha Demo', 'Ravi Demo']);
    const references = ready.map((card: { reference: string }) => card.reference);
    const handover = { cards: references, agentReference: 'DEMO-AGENT-01', handedOverOn: todayInIndia() };
    expect((await page.request.post('/api/agency/printing-batches', { headers, data: { cards: [references[0], references[0]] } })).status()).toBe(400);
    expect((await page.request.post('/api/agency/handover-batches', { headers, data: handover })).status()).toBe(409);

    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Agency workspace' })).toBeVisible();
    await page.getByLabel('Select Nisha Demo').check();
    await page.getByLabel('Select Ravi Demo').check();
    const queuing = page.waitForResponse(response => response.url().endsWith('/printing-batches') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Create print batch' }).click();
    const queued = await queuing;
    expect(queued.status()).toBe(201);
    const { reference: batch } = await queued.json();
    expect((await page.request.post('/api/agency/handover-batches', { headers, data: handover })).status()).toBe(409);
    expect((await operator.post('/api/operator/delivery/' + references[0] + '/challenge', {
      headers: operatorHeaders, data: { method: 'OTP' },
    })).status()).toBe(409);
    expect((await operator.get('/api/agency/printing-batches/' + batch + '/export')).status()).toBe(403);

    const downloading = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Export batch CSV' }).click();
    const csv = await downloading;
    expect(csv.suggestedFilename()).toBe('demo-print-' + batch + '.csv');
    const csvPath = info.outputPath('print-batch.csv');
    await csv.saveAs(csvPath);
    const content = await readFile(csvPath, 'utf-8');
    expect(content).toContain('batch_reference,card_reference,demo_member');
    expect(content).toContain('"Nisha Demo"');
    expect(content).toContain('"Ravi Demo"');
    expect(content).not.toContain('Asha Demo');
    const printed = '/api/agency/printing-batches/' + batch + '/printed';
    expect((await page.request.post(printed, { headers, data: { printedOn: '2099-01-01' } })).status()).toBe(400);
    await page.getByRole('button', { name: 'Mark printed' }).click();
    await expect(page.getByText('Print date recorded.', { exact: true })).toBeVisible();
    await page.getByLabel('Select Nisha Demo').check();
    await page.getByLabel('Select Ravi Demo').check();
    await page.getByLabel('Demo delivery agent').selectOption('DEMO-AGENT-01');
    await page.getByRole('button', { name: 'Confirm handover' }).click();
    await expect(page.getByText(/Handover recorded\./)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Open fulfillment for Nisha Demo' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('agency-handover.png'), fullPage: true });
    expect((await page.request.post(printed, { headers, data: { printedOn: todayInIndia() } })).status()).toBe(409);
    expect((await page.request.post('/api/agency/handover-batches', { headers, data: handover })).status()).toBe(409);
  } finally {
    await operator.dispose();
  }
});

test('agency final receipt requires the handed-over card and records one result under concurrent confirmation',
  async ({ request, playwright }) => {
    const other = await playwright.request.newContext({ baseURL });
    try {
      const [headers, otherHeaders] = await Promise.all([login(request, 'demo-agency'), login(other, 'demo-agency')]);
      const { cards } = await (await request.get('/api/agency/workspace')).json();
      const nisha = cards.find((card: { memberName: string }) => card.memberName === 'Nisha Demo');
      const ravi = cards.find((card: { memberName: string }) => card.memberName === 'Ravi Demo');
      expect(nisha).toMatchObject({ status: 'HANDED_OVER', agentName: 'Nila Demo', agentContact: 'DEMO-CONTACT-01' });
      expect(nisha.handoverBatch).toBe(ravi.handoverBatch);
      const path = '/api/agency/delivery/' + nisha.reference;
      const [first, second] = await Promise.all([
        issue(request, headers, path, 'FINGERPRINT'), issue(other, otherHeaders, path, 'FINGERPRINT'),
      ]);
      expect(first.demoCode).toBeNull();
      expect((await confirm(request, headers, '/api/agency/delivery/' + ravi.reference, first)).status()).toBe(400);
      const completed = await Promise.all([confirm(request, headers, path, first), confirm(other, otherHeaders, path, second)]);
      expect(completed.map(response => response.status()).sort()).toEqual([200, 409]);
      const record = await (await request.get(path)).json();
      expect(record.card.status).toBe('DELIVERED');
      expect(record.canDeliver).toBe(false);
      expect(record.history.map((event: { type: string }) => event.type)).toEqual(['PRINT_QUEUED', 'PRINTED', 'HANDED_OVER', 'DELIVERED']);
    } finally {
      await other.dispose();
    }
  });
