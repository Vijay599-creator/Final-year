import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    actionTimeout: 10000,
    launchOptions: { executablePath: process.env.BIS_CHROMIUM_PATH },
  },
  projects: [
    { name: 'core workflows', testIgnore: ['**/family-changes.spec.ts', '**/card-fulfillment.spec.ts', '**/card-deactivation.spec.ts'] },
    { name: 'family changes', testMatch: '**/family-changes.spec.ts', dependencies: ['core workflows'] },
    { name: 'card fulfillment', testMatch: '**/card-fulfillment.spec.ts', dependencies: ['family changes'] },
    { name: 'card deactivation', testMatch: '**/card-deactivation.spec.ts', dependencies: ['card fulfillment'] },
  ],
});
