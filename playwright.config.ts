import { defineConfig, devices } from '@playwright/test';

const e2ePort = process.env.VORNIX_E2E_PORT || '4317';
const e2eBaseURL = `http://127.0.0.1:${e2ePort}`;

/**
 * VORNIX Playwright Configuration
 * E2E Test Configuration
 */
export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  /* Fail the build on CI if test.meta.failedOnly is set */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI ? 2 : 0,
  /* Keep local database-backed browser checks predictable. */
  workers: 1,
  /* Reporter configuration */
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
  ],
  /* Global setup and teardown */
  use: {
    /* Base URL to use in tests */
    baseURL: e2eBaseURL,
    /* Collect trace on retry */
    trace: 'on-first-retry',
  },
  /* Configure projects for testing */
  projects: [
    {
      name: 'Development',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'Mobile Chrome',
      use: { ...devices['Pixel 5'] },
    },
    {
      name: 'Desktop Firefox',
      use: { ...devices['Desktop Firefox'] },
    },
  ],
  /* Web Server configuration */
  webServer: {
    command: `node scripts/dev-local.mjs --port ${e2ePort}`,
    url: e2eBaseURL,
    env: {
      // Browser checks must stay isolated from the linked Neon development branch.
      VORNIX_DATABASE_MODE: 'local',
      // Keep fail-closed email tests isolated from the configured Gmail sender.
      SMTP_USER: '',
      SMTP_APP_PASSWORD: '',
      // Browser checks must never create payments with a configured provider account.
      NOWPAYMENTS_MODE: 'sandbox',
      NOWPAYMENTS_API_KEY: '',
      NOWPAYMENTS_WEBHOOK_SECRET: '',
      DIRECT_WALLET_ADDRESS: '',
      // Never share Next's development output with the user's running app.
      NEXT_DIST_DIR: '.next-e2e',
    },
    reuseExistingServer: false,
  },
});
