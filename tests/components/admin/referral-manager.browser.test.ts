import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, type Browser } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

let server: ViteDevServer;
let browser: Browser;
let baseUrl: string;
let cacheDir: string;
beforeAll(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'vornix-referral-ui-'));
  server = await createServer({ configFile: false, envDir: false, cacheDir,
    root: process.cwd(), resolve: { alias: { '@': resolve('src') } },
    oxc: { jsx: { runtime: 'automatic' } },
    server: { host: '127.0.0.1', port: 0, watch: null },
    plugins: [{ name: 'referral-test-page', configureServer(vite) {
      vite.middlewares.use('/referral-test', async (_request, response) => {
        response.setHeader('Content-Type', 'text/html');
        response.end(await vite.transformIndexHtml('/referral-test', `<html><body><div id="root"></div><script type="module">
          import React from 'react';
          import {createRoot} from 'react-dom/client';
          import {ReferralManager} from '/src/components/admin/ReferralManager.tsx';
          createRoot(document.getElementById('root')).render(React.createElement(ReferralManager));
        </script></body></html>`));
      });
    } }],
  });
  await server.listen();
  const address = server.httpServer!.address();
  if (!address || typeof address === 'string') throw new Error('Test server address unavailable');
  baseUrl = `http://127.0.0.1:${address.port}/referral-test`;
  browser = await chromium.launch({ headless: true });
}, 20_000);
afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (cacheDir && resolve(cacheDir).startsWith(resolve(tmpdir()) + '\\vornix-referral-ui-')) await rm(cacheDir, { recursive: true, force: true });
});

const data = () => ({ campaign: { signupEnabled: true, telegramEnabled: false, telegramTarget: 10, telegramChatId: null, rewardProductId: 'product-1' },
  referrals: 0, recentSignups: [], invites: 1, joins: 10, botConfigured: false,
  referrers: [], milestoneHistogram: [1, 2, 5, 9].map((milestone) => ({ milestone, websiteUsers: 0, communityUsers: 0 })), target: 10,
  products: [{ id: 'product-1', name: 'Foundation 5K', isPublished: true }],
  rewards: [{ id: 'reward-1', milestone: 10, status: 'ELIGIBLE', source: 'TELEGRAM_REFERRAL', earnedAt: new Date().toISOString(), grantedOrderId: null,
    order: null, owner: { email: 'trader@example.invalid', name: 'Trader' } }],
});

describe('ReferralManager browser interactions with an isolated mock API', () => {
  it('grants once while busy, shows the queued order, then retries the same reward', async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const requests: unknown[] = [];
    let release!: () => void;
    const waiting = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/admin/referrals', async (route) => {
      if (route.request().method() === 'GET') return route.fulfill({ json: data() });
      requests.push(route.request().postDataJSON());
      if (requests.length === 1) await waiting;
      return route.fulfill({ json: { reward: { id: 'reward-1', status: 'GRANTED', grantedOrderId: 'order-1' },
        order: { id: 'order-1', status: requests.length === 1 ? 'PAID' : 'FULFILLED', evaluationId: requests.length === 1 ? null : 'evaluation-1' } } });
    });
    try {
      await page.goto(baseUrl);
      await page.getByRole('button', { name: 'Grant 5K account', exact: true }).click({ timeout: 5000 });
      expect(await page.getByRole('button', { name: 'Granting…', exact: true }).isDisabled()).toBe(true);
      release();
      await page.getByRole('button', { name: 'Retry fulfillment', exact: true }).waitFor();
      expect(await page.getByText('Awaiting verified stock', { exact: true }).count()).toBe(1);
      await page.getByRole('button', { name: 'Retry fulfillment', exact: true }).click();
      await page.getByText('Account assigned · view activation status', { exact: true }).waitFor();
      expect(requests).toEqual([{ rewardId: 'reward-1', action: 'GRANT' }, { rewardId: 'reward-1', action: 'GRANT' }]);
      expect(await page.getByRole('button', { name: 'Grant 5K account' }).count()).toBe(0);
      expect(await page.getByRole('button', { name: 'Restore', exact: true }).count()).toBe(0);
      expect(await page.getByRole('link', { name: 'View evaluation', exact: true }).getAttribute('href')).toBe('/admin/evaluations');
    } finally { release(); await page.close(); }
  }, 15_000);

  it('shows a recoverable grant error and permits a retry without changing reward status', async () => {
    const page = await browser.newPage();
    await page.route('**/api/admin/referrals', (route) => route.fulfill(route.request().method() === 'GET'
      ? { json: data() } : { status: 409, json: { error: 'More active members required.' } }));
    try {
      await page.goto(baseUrl);
      await page.getByRole('button', { name: 'Grant 5K account', exact: true }).click({ timeout: 5000 });
      await page.getByRole('alert').filter({ hasText: 'More active members required.' }).waitFor();
      expect(await page.getByRole('button', { name: 'Grant 5K account', exact: true }).isEnabled()).toBe(true);
      expect(await page.getByText('ELIGIBLE', { exact: true }).count()).toBe(1);
    } finally { await page.close(); }
  }, 15_000);
});
