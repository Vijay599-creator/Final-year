import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5174';
const prefix = '/api/operator/family-changes';
const lookup = '/api/operator/families?scheme=PMJAY&state=Haryana&subScheme=PMJAY+CHIRAYU+EXT+%28NHM%29&district=Gurugram&criterion=';
const demoPassword = 'BisDemoPassword!';
const candidateCases = '/api/review/cases/';
type Actor = 'demo-operator' | 'demo-isa' | 'demo-sha' | 'demo-csc' | 'beneficiary';
type Headers = Record<string, string>;

async function login(request: APIRequestContext, actor: Actor) {
  const { csrfToken } = await (await request.get('/api/session')).json();
  const headers = { 'X-CSRF-TOKEN': csrfToken };
  const portal = actor === 'beneficiary' ? 'BENEFICIARY' : actor === 'demo-csc' ? 'CSC' : 'OPERATOR';
  const started = await request.post('/api/auth/challenges', {
    headers, data: { portal, identifier: portal === 'BENEFICIARY' ? '9000000001' : actor },
  });
  expect(started.status()).toBe(200);
  let proof = await started.json();
  if (portal === 'CSC') {
    const continued = await request.post('/api/auth/csc/continue', {
      headers, data: { challengeId: proof.challengeId, answer: demoPassword, captcha: proof.captcha },
    });
    expect(continued.status()).toBe(200);
    proof = await continued.json();
  }
  const response = await request.post('/api/auth/verify', {
    headers, data: { challengeId: proof.challengeId, answer: proof.demoCode ?? demoPassword, captcha: proof.captcha },
  });
  expect(response.status()).toBe(200);
  return { 'X-CSRF-TOKEN': (await (await request.get('/api/session')).json()).csrfToken };
}

async function searchFamily(page: Page) {
  await page.goto('/operator/families');
  await page.getByRole('button', { name: 'Use sample family ID' }).click();
  await page.getByRole('button', { name: 'Search', exact: true }).click();
}

async function enterCodes(page: Page) {
  const identity = (await page.getByText('Simulated identity code').textContent())!.match(/\d{6}/)![0];
  const operator = (await page.getByText('Simulated operator code').textContent())!.match(/\d{6}/)![0];
  await page.getByLabel('Identity OTP').fill(identity);
  await page.getByLabel('Operator OTP').fill(operator);
  await page.getByRole('button', { name: 'Verify both parties' }).click();
  await expect(page.getByRole('heading', { name: 'Review the verified sample' })).toBeVisible();
}

function decision(client: APIRequestContext, headers: Headers, reference: string, action: string) {
  return client.post(candidateCases + reference + '/decision', { headers, data: {
    decision: action, comparedRecords: true, checkedVerification: true, remarks: 'Reviewed the synthetic family change.',
  } });
}

async function proof(client: APIRequestContext, headers: Headers, target: string, identityReference: string) {
  const challenge = await client.post(target + '/challenge', { headers, data: { identityReference, method: 'IRIS' } });
  expect(challenge.status()).toBe(200);
  const issued = await challenge.json();
  expect(issued.demoCode).toBeNull();
  expect((await client.post(target + '/verify', {
    headers, data: { challengeId: issued.challengeId, operatorCode: issued.operatorCode, confirmSample: true },
  })).status()).toBe(204);
  return issued.challengeId as string;
}

test('operator links an identity only after ISA approval and preserves the existing card', async ({ page, playwright }, info) => {
  const isa = await playwright.request.newContext({ baseURL });
  const beneficiary = await playwright.request.newContext({ baseURL });
  try {
    const [, isaHeaders] = await Promise.all([login(page.request, 'demo-operator'), login(isa, 'demo-isa'), login(beneficiary, 'beneficiary')]);
    const original = await (await beneficiary.get('/api/ekyc/members/1')).json();
    expect(original.request.cardReference).toEqual(expect.any(String));
    expect((await beneficiary.get(prefix + '/IDENTITY_LINK/1')).status()).toBe(403);

    await searchFamily(page);
    await page.getByRole('link', { name: 'Open identity link for Asha Demo' }).click();
    await page.getByLabel('Synthetic identity').selectOption('SYN-LINK-001');
    await page.getByRole('button', { name: 'Start verification', exact: true }).click();
    await enterCodes(page);
    await page.getByLabel('I consent to submitting this synthetic request.').check();
    const saved = page.waitForResponse(response => response.url().endsWith('/IDENTITY_LINK/1/submit'));
    await page.getByRole('button', { name: 'Submit for ISA review' }).click();
    const response = await saved;
    expect(response.status()).toBe(201);
    const result = await response.json();
    expect(result).toMatchObject({ status: 'PENDING_ISA', score: 100 });
    await expect(page.getByText('Pending ISA review', { exact: true })).toBeVisible();
    expect((await (await page.request.get(prefix + '/IDENTITY_LINK/1')).json()).target.linkedIdentityReference).toBeNull();
    await page.screenshot({ path: info.outputPath('identity-link-review.png'), fullPage: true });
    const review = await (await isa.get(candidateCases + result.reference)).json();
    expect(review.details).toMatchObject({
      summary: { kind: 'IDENTITY_LINK', score: 100 }, familyChange: { identityReference: 'SYN-LINK-001' },
    });
    expect((await decision(isa, isaHeaders, result.reference, 'APPROVE')).status()).toBe(200);
    await page.reload();
    await expect(page.getByText('Linked identity SYN-LINK-001', { exact: true })).toBeVisible();
    const found = await (await page.request.get(lookup + 'IDENTITY&query=SYN-LINK-001')).json();
    expect(found[0].members.find((member: { id: number }) => member.id === 1).linkedIdentityReference).toBe('SYN-LINK-001');
    const current = await (await beneficiary.get('/api/ekyc/members/1')).json();
    expect(current.request.cardReference).toBe(original.request.cardReference);
  } finally {
    await Promise.all([isa.dispose(), beneficiary.dispose()]);
  }
});

test('CSC submits a sample document and SHA approval adds a member after referral', async ({ page, playwright }, info) => {
  const isa = await playwright.request.newContext({ baseURL });
  const sha = await playwright.request.newContext({ baseURL });
  try {
    const [, isaHeaders, shaHeaders] = await Promise.all([login(page.request, 'demo-csc'), login(isa, 'demo-isa'), login(sha, 'demo-sha')]);
    expect((await page.request.get(prefix + '/FAMILY_ADDITION/2')).status()).toBe(404);
    await page.setViewportSize({ width: 390, height: 844 });
    await searchFamily(page);
    await page.getByRole('link', { name: 'Add family member' }).click();
    await page.getByLabel('Synthetic identity').selectOption('SYN-ADD-001');
    await page.getByRole('button', { name: 'Start verification', exact: true }).click();
    await enterCodes(page);
    const evidence = await page.request.get(prefix + '/evidence');
    expect(evidence.status()).toBe(200);
    const buffer = await evidence.body();
    expect(buffer.toString()).toContain('DEMONSTRATION SUPPORTING DOCUMENT');
    await page.getByLabel('Attach sample supporting document').setInputFiles({
      name: 'invalid.txt', mimeType: 'text/plain', buffer: Buffer.from('Different demo bytes'),
    });
    await page.getByLabel('I consent to submitting this synthetic request.').check();
    await page.getByRole('button', { name: 'Submit for ISA review' }).click();
    await expect(page.getByRole('alert')).toContainText('provided synthetic supporting document');
    await page.getByLabel('Attach sample supporting document').setInputFiles({ name: 'family-evidence.txt', mimeType: 'text/plain', buffer });
    const saved = page.waitForResponse(response => response.url().endsWith('/FAMILY_ADDITION/1/submit'));
    await page.getByRole('button', { name: 'Submit for ISA review' }).click();
    const response = await saved;
    expect(response.status()).toBe(201);
    const result = await response.json();
    await expect(page.getByText('Pending ISA review', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
    await page.screenshot({ path: info.outputPath('family-addition-review.png'), fullPage: true });

    const before = await (await page.request.get(lookup + 'NAME&query=Tara+Demo')).json();
    expect(before).toEqual([]);
    const review = await (await isa.get(candidateCases + result.reference)).json();
    expect(review.details).toMatchObject({
      summary: { kind: 'FAMILY_ADDITION', score: null },
      familyChange: { relationship: 'Child', documentReference: 'DEMO-DOC-001', documentDigest: expect.stringMatching(/^[0-9a-f]{64}$/) },
    });
    expect(await (await isa.get(candidateCases + result.reference + '/evidence')).body()).toEqual(buffer);
    expect((await decision(sha, shaHeaders, result.reference, 'APPROVE')).status()).toBe(409);
    expect((await decision(isa, isaHeaders, result.reference, 'RECOMMEND_REJECTION')).status()).toBe(200);
    expect((await decision(sha, shaHeaders, result.reference, 'APPROVE')).status()).toBe(200);
    await page.reload();
    await expect(page.getByText('Approved by SHA', { exact: true })).toBeVisible();
    const after = await (await page.request.get(lookup + 'IDENTITY&query=SYN-ADD-001')).json();
    const member = after[0].members.find((item: { name: string }) => item.name === 'Tara Demo');
    expect(member).toMatchObject({ relationship: 'Child', activeCard: false, verificationStatus: 'Identified' });
    expect((await page.request.get('/api/ekyc/members/' + member.id)).status()).toBe(200);
  } finally {
    await Promise.all([isa.dispose(), sha.dispose()]);
  }
});

test('concurrent staff submissions reserve one identity and SHA rejection leaves the family unchanged', async ({ request, playwright }) => {
  const other = await playwright.request.newContext({ baseURL });
  const isa = await playwright.request.newContext({ baseURL });
  const sha = await playwright.request.newContext({ baseURL });
  const target = prefix + '/FAMILY_ADDITION/1';
  try {
    const [headers, otherHeaders, isaHeaders, shaHeaders] = await Promise.all([
      login(request, 'demo-operator'), login(other, 'demo-operator'), login(isa, 'demo-isa'), login(sha, 'demo-sha'),
    ]);
    expect((await request.post(target + '/challenge', {
      headers, data: { identityReference: '123456789012', method: 'OTP' },
    })).status()).toBe(400);
    const [first, second] = await Promise.all([
      proof(request, headers, target, 'SYN-ADD-002'), proof(other, otherHeaders, target, 'SYN-ADD-002'),
    ]);
    const fixture = await (await request.get(prefix + '/evidence')).body();
    const send = (client: APIRequestContext, auth: Headers, challengeId: string) => client.post(target + '/submit', {
      headers: auth, multipart: {
        submission: { name: 'submission.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({
          challengeId, relationship: 'CHILD', documentType: 'BIRTH_RECORD', documentReference: 'DEMO-DOC-002', consent: true,
        })) },
        evidence: { name: 'family-evidence.txt', mimeType: 'text/plain', buffer: fixture },
      },
    });
    const results = await Promise.all([send(request, headers, first), send(other, otherHeaders, second)]);
    expect(results.map(result => result.status()).sort()).toEqual([201, 409]);
    const { reference } = await results.find(result => result.ok())!.json();
    expect((await decision(isa, isaHeaders, reference, 'RECOMMEND_REJECTION')).status()).toBe(200);
    expect((await decision(sha, shaHeaders, reference, 'REJECT')).status()).toBe(200);
    expect(await (await request.get(lookup + 'IDENTITY&query=SYN-ADD-002')).json()).toEqual([]);
    expect((await (await sha.get(candidateCases + reference)).json()).details.summary.status).toBe('REJECTED');
  } finally {
    await Promise.all([other.dispose(), isa.dispose(), sha.dispose()]);
  }
});
