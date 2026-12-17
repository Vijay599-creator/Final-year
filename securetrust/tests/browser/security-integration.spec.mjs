import { test,expect } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const { ST_TEST_PORTAL_ORIGIN:origin, ST_TEST_SUPABASE_URL:url, ST_TEST_SERVICE_ROLE_KEY:secret, ST_TEST_PUBLISHABLE_KEY:key, ST_ALLOW_DESTRUCTIVE_STAGE_TESTS:approved }=process.env;
const enabled=Boolean(origin&&url&&secret&&key&&approved==='yes'&&!url.includes('svgoqdurftehcrmeccvo'));
const endpoint=url?new URL('/functions/v1/securetrust-security',url).href:'';

test('isolated staging: passkey, replay, face consent, and one-use account recovery',async({page,context,request})=>{
  test.skip(!enabled,'Requires an approved disposable staging stack with synthetic face enabled.');
  test.setTimeout(120000);
  const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
  const email=`test-${randomUUID()}@securetrust-fixture.invalid`, password=`Test-${randomUUID()}!`;
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
  if(created.error)throw Error('Could not provision a staging fixture.');
  const id=created.data.user.id;
  try {
    const client=await context.newCDPSession(page);
    await client.send('WebAuthn.enable');
    await client.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});
    const invoke=(body,requestOrigin=origin)=>request.post(endpoint,{data:body,headers:{origin:requestOrigin,apikey:key}});
    expect((await invoke({action:'authenticate_options'},'https://wrong-origin.invalid')).status()).toBe(403);
    await page.goto('/');
    const signIn=async()=>{
      await page.getByText('Set up your first passkey',{exact:true}).click();
      await page.getByRole('textbox',{name:'Email address',exact:true}).fill(email);
      await page.getByLabel(/your password/i).fill(password);
      await page.getByRole('button',{name:'Sign in',exact:true}).click();
      await expect(page.getByRole('heading',{name:'Beneficiary',exact:true})).toBeVisible();
    };
    const openSecurity=async()=>{
      await page.getByRole('navigation',{name:'Workspace'}).getByRole('button',{name:'Account security'}).click();
      await expect(page.getByRole('button',{name:'Add passkey'})).toBeEnabled();
    };
    await signIn();await openSecurity();
    const run=page.getByRole('button',{name:'Run synthetic test'});
    await expect(run).toBeDisabled();
    await page.getByRole('checkbox',{name:/I consent/}).check();
    await page.getByLabel('Test scenario').selectOption('fail');
    await run.click();
    await expect(page.getByText(/Synthetic failure recorded/)).toBeVisible();
    await page.getByRole('button',{name:'Delete my test results'}).click();
    await expect(page.getByText(/Test results deleted/)).toBeVisible();
    await page.getByLabel('Current password').fill(password);
    await page.getByLabel('Device name').fill('CI virtual key');
    await page.getByRole('button',{name:'Add passkey'}).click();
    await expect(page.getByText('Passkey registered.')).toBeVisible();
    await page.getByLabel('Current password').fill(password);
    await page.getByRole('button',{name:'Create recovery kit'}).click();
    const codes=page.locator('.recovery-shares code');
    await expect(codes).toHaveCount(3);
    const shares=await codes.allTextContents();
    await page.getByRole('button',{name:'Hide shares permanently'}).click();
    await expect(codes).toHaveCount(0);
    await page.getByRole('button',{name:'Sign out'}).click();
    await expect(page.getByRole('heading',{name:'Sign in to the portal'})).toBeVisible();
    const finish=page.waitForRequest(req=>req.url()===endpoint&&req.method()==='POST'&&req.postDataJSON()?.action==='authenticate_finish');
    await page.getByRole('button',{name:'Sign in with a passkey'}).click();
    const assertion=(await finish).postDataJSON();
    await expect(page.getByRole('heading',{name:'Beneficiary',exact:true})).toBeVisible();
    expect((await invoke(assertion)).status()).toBe(400);
    await openSecurity();
    await page.getByLabel('Current password').fill(password);
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Revoke CI virtual key'}).click();
    await expect(page.getByText('Passkey revoked.')).toBeVisible();
    await page.getByRole('button',{name:'Sign out'}).click();
    await page.getByRole('link',{name:'Recover with shares'}).click();
    await page.getByLabel('Recovery shares').fill(shares.slice(0,2).join('\n'));
    await page.getByRole('button',{name:'Recover account'}).click();
    await expect(page.getByRole('heading',{name:'Set a new password'})).toBeVisible();
    expect((await invoke({action:'recovery_finish',shares:shares.slice(0,2)})).status()).toBe(400);
    await page.getByLabel('New password').fill(`Updated-${randomUUID()}!`);
    await page.getByRole('button',{name:'Save password'}).click();
    await expect(page.getByRole('heading',{name:'Sign in to the portal'})).toBeVisible();
  } finally {
    await admin.auth.admin.deleteUser(id);
  }
});
