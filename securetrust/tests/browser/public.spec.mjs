import { test,expect } from '@playwright/test';

test('landing, login tabs, accessibility controls and public navigation',async({page})=>{
  await page.goto('/');
  await expect(page.getByRole('heading',{name:/your health coverage/i})).toBeVisible();
  const login = page.getByRole('region',{name:'Sign in to the portal'});
  await expect(login.getByRole('button',{name:'Sign in with a passkey',exact:true})).toBeVisible();
  await expect(login.getByRole('button',{name:'Send OTP',exact:true})).toHaveCount(0);
  await expect(login.getByRole('textbox',{name:/CAPTCHA/i})).toHaveCount(0);
  await login.getByText('Set up your first passkey',{exact:true}).click();
  await expect(login.getByRole('textbox',{name:'Email address',exact:true})).toBeVisible();
  await expect(login.getByRole('button',{name:'Create an account',exact:true})).toBeVisible();
  await login.getByRole('button',{name:'Operator',exact:true}).click();
  await expect(login.getByRole('tab',{name:'Operator Passkey'})).toBeVisible();
  await login.getByRole('button',{name:'Beneficiary',exact:true}).click();
  await page.getByRole('button',{name:/accessibility/i}).click();
  await expect(page.locator('html')).toHaveClass(/large-text/);
  await page.getByRole('link',{name:'Recover with shares'}).click();
  await expect(page.getByRole('heading',{name:'Recover with shares'})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Recovery shares'})).toBeVisible();
  await page.getByRole('link',{name:'Verify QR',exact:true}).click();
  await page.getByLabel('Verification code or link').fill('not a verification link');
  await page.getByRole('button',{name:'Verify card'}).click();
  await expect(page.getByRole('status')).toContainText('Invalid QR');
});

test('mobile navigation and responsive width',async({page})=>{
  await page.setViewportSize({width:375,height:760});
  await page.goto('/');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await page.getByRole('button',{name:'Open menu'}).click();
  await page.getByRole('link',{name:'Help & Support',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Help & support'})).toBeVisible();
});
