import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir:'./tests/browser',
  testMatch:'*.spec.mjs',
  fullyParallel:false,
  workers:1,
  reporter:process.env.CI?'github':'list',
  use:{ baseURL:process.env.ST_TEST_PORTAL_ORIGIN||'http://localhost:5173', ...devices['Desktop Chrome'], trace:'off', screenshot:'off', video:'off' },
  webServer:process.env.ST_TEST_PORTAL_ORIGIN?undefined:{command:'pnpm dev --strictPort --port 5173',url:'http://localhost:5173',reuseExistingServer:!process.env.CI},
});
