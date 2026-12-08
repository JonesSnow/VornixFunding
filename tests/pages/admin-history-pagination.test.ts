import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { chromium, expect as browserExpect, type Browser, type Page, type Route } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';

// Mount the actual client screens in an isolated browser. All API traffic is
// intercepted; no application server, credentials, or database is used.
const require = createRequire(import.meta.url);
const project = resolve(import.meta.dirname, '../..').replaceAll('\\', '/');
const fsProject = project.startsWith('/') ? project : `/${project}`;
let directory: string;
let server: ViteDevServer;
let browser: Browser;
let origin: string;

beforeAll(async () => {
  directory = await mkdtemp(resolve(tmpdir(), 'vornix-admin-history-'));
  await writeFile(resolve(directory, 'index.html'), `<div id="root"></div><script type="module">
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    const screens = {
      support: async () => (await import('/@fs${fsProject}/src/app/admin/(routes)/support/page.tsx')).default,
      payments: async () => (await import('/@fs${fsProject}/src/app/admin/(routes)/payments/page.tsx')).default,
      discounts: async () => (await import('/@fs${fsProject}/src/components/admin/DiscountCodeManager.tsx')).DiscountCodeManager,
    };
    const Screen = await screens[location.search.slice(1)]();
    createRoot(document.getElementById('root')).render(React.createElement(Screen));
  </script>`);
  server = await createServer({
    configFile: false, root: directory, envDir: directory, publicDir: false,
    cacheDir: resolve(directory, 'cache'), logLevel: 'error',
    oxc: { jsx: { runtime: 'automatic' } },
    resolve: { alias: { '@': `${project}/src`, react: dirname(require.resolve('react')), 'react-dom': dirname(require.resolve('react-dom')) } },
    server: { host: '127.0.0.1', port: 0, hmr: false, watch: null, fs: { allow: [directory, project] } },
  });
  await server.listen();
  origin = server.resolvedUrls!.local[0];
  browser = await chromium.launch({ headless: true });
}, 30_000);

afterAll(async () => {
  await browser?.close();
  await server?.close();
  if (directory) await rm(directory, { recursive: true, force: true });
});

const customer = { id: 'customer-1', name: 'Trader', email: 'trader@example.invalid' };
const ticket = (id: string) => ({ id, subject: `Request ${id}`, description: 'Help with my account', status: 'OPEN', priority: 'NORMAL', createdAt: '2026-11-01T00:00:00Z', updatedAt: '2026-11-01T00:00:00Z', customer });
const payment = (id: string) => ({ id, status: 'COMPLETED', amount: 7, currency: 'USD', provider: 'PROMO_CODE', customer, order: { id: `order-${id}`, status: 'FULFILLED', reservedAccountId: null, product: { name: `Programme ${id}`, size: 'K5', category: 'BEGINNER' } }, confirmedAt: null, createdAt: '2026-11-01T00:00:00Z' });
const redemption = (id: string) => ({ id, codeValue: 'WELCOME10', baseAmount: '10', discountAmount: '1', finalAmount: '9', redeemedAt: '2026-11-01T00:00:00Z', customer: { ...customer, name: `Trader ${id}` }, order: { id: `order-${id}`, status: 'PAID', currency: 'USD' } });
const fulfill = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
async function newPage(options?: Parameters<Browser['newPage']>[0]) {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(3000);
  page.setDefaultNavigationTimeout(15000);
  page.on('pageerror', (error) => console.error(error.message));
  return page;
}

// Cold Vite compilation can contend with parallel build/E2E work. Allow that
// time only for the selected screen's first render; keep action timeouts short.
const initialRenderTimeout = 15_000;

describe('admin history controls', { timeout: 20_000 }, () => {
  it.each(['support', 'payments'])('%s still renders legacy responses without pagination metadata', async (screen) => {
    const page = await newPage();
    try {
      const loadedScreens: string[] = [];
      page.on('request', (request) => {
        const path = decodeURIComponent(new URL(request.url()).pathname);
        if (/\/admin\/\(routes\)\/(support|payments)\/page\.tsx$|\/admin\/DiscountCodeManager\.tsx$/.test(path)) loadedScreens.push(path);
      });
      const key = screen === 'support' ? 'tickets' : 'payments';
      await page.route(`**/api/admin/${screen}*`, (route) => fulfill(route, { [key]: [screen === 'support' ? ticket('legacy') : payment('legacy')] }));
      await page.goto(`${origin}?${screen}`, { waitUntil: 'domcontentloaded' });
      await browserExpect(page.getByText(screen === 'support' ? 'Request legacy' : 'Programme legacy', { exact: screen === 'support' })).toBeVisible({ timeout: initialRenderTimeout });
      expect(loadedScreens).toEqual([`/@fs${fsProject}/src/app/admin/(routes)/${screen}/page.tsx`]);
      await browserExpect(page.getByRole('button', { name: /Load older/ })).toHaveCount(0);
      await browserExpect(page.getByRole('alert')).toHaveCount(0);
    } finally { await page.close(); }
  });

  it.each([
    { screen: 'support', key: 'tickets', row: ticket, older: 'Load older requests', content: (id: string) => `Request ${id}` },
    { screen: 'payments', key: 'payments', row: payment, older: 'Load older payments', content: (id: string) => `Programme ${id}` },
  ])('$screen appends older records, announces loading, and retries without losing history', async ({ screen, key, row, older, content }) => {
    const page = await newPage();
    try {
      let attempts = 0;
      let pending: Route | undefined;
      await page.route(`**/api/admin/${screen}*`, (route) => {
        if (!new URL(route.request().url()).searchParams.has('cursor')) return fulfill(route, { [key]: [row('new')], hasMore: true, nextCursor: 'new' });
        attempts += 1;
        if (attempts === 1) return fulfill(route, { error: 'History temporarily unavailable' }, 503);
        pending = route;
      });
      await page.goto(`${origin}?${screen}`, { waitUntil: 'domcontentloaded' });
      await browserExpect(page.getByRole('button', { name: older, exact: true })).toBeVisible({ timeout: initialRenderTimeout });
      await page.getByRole('button', { name: older, exact: true }).click();
      await browserExpect(page.getByRole('alert').filter({ hasText: 'History temporarily unavailable' })).toBeVisible();
      await browserExpect(page.getByText(content('new'), { exact: screen === 'support' })).toBeVisible();
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await browserExpect(page.getByRole('status').filter({ hasText: /Loading older/ })).toBeVisible();
      await browserExpect(page.getByRole('button', { name: /Loading older/ })).toBeDisabled();
      await fulfill(pending!, { [key]: [row('old')], hasMore: false, nextCursor: null });
      await browserExpect(page.getByText(content('old'), { exact: screen === 'support' })).toBeVisible();
      await browserExpect(page.getByText(content('new'), { exact: screen === 'support' })).toBeVisible();
      await browserExpect(page.getByRole('button', { name: older, exact: true })).toHaveCount(0);
      expect(attempts).toBe(2);
    } finally { await page.close(); }
  });

  it.each(['support', 'payments'])('%s ignores an older page response after the status filter changes', async (screen) => {
    const page: Page = await newPage();
    try {
      const key = screen === 'support' ? 'tickets' : 'payments';
      const row = screen === 'support' ? ticket : payment;
      let pending: Route | undefined;
      await page.route(`**/api/admin/${screen}*`, (route) => {
        const params = new URL(route.request().url()).searchParams;
        if (params.has('cursor')) { pending = route; return; }
        return fulfill(route, { [key]: [row(params.has('status') ? 'filtered' : 'new')], hasMore: !params.has('status'), nextCursor: params.has('status') ? null : 'new' });
      });
      await page.goto(`${origin}?${screen}`, { waitUntil: 'domcontentloaded' });
      await browserExpect(page.getByRole('button', { name: /Load older/ })).toBeVisible({ timeout: initialRenderTimeout });
      await page.getByRole('button', { name: /Load older/ }).click();
      await browserExpect.poll(() => Boolean(pending)).toBe(true);
      await page.getByLabel(screen === 'support' ? 'Filter by status' : 'Status', { exact: true }).selectOption(screen === 'support' ? 'CLOSED' : 'FAILED');
      await browserExpect(page.getByText(screen === 'support' ? 'Request filtered' : 'Programme filtered', { exact: screen === 'support' })).toBeVisible();
      const staleResponse = page.waitForResponse((response) => new URL(response.url()).searchParams.has('cursor'));
      await fulfill(pending!, { [key]: [row('stale')], hasMore: false, nextCursor: null });
      await (await staleResponse).finished();
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await browserExpect(page.getByText(screen === 'support' ? 'Request stale' : 'Programme stale', { exact: screen === 'support' })).toHaveCount(0);
      await browserExpect(page.getByRole('button', { name: /Load older/ })).toHaveCount(0);
    } finally { await page.close(); }
  });

  it('loads redemption history on demand for archived codes and retries a failed older page', async () => {
    const page = await newPage({ viewport: { width: 390, height: 844 } });
    try {
      const historyRequests: URL[] = [];
      let attempts = 0;
      await page.route('**/api/admin/discount-codes*', (route) => {
        const url = new URL(route.request().url());
        if (!url.searchParams.has('codeId')) return fulfill(route, { codes: [{ id: 'code-1', code: 'WELCOME10', kind: 'PERCENTAGE', value: '10', isActive: false, showPublicly: false, archivedAt: '2026-11-01T00:00:00Z', startsAt: null, expiresAt: null, maxRedemptions: null, maxRedemptionsPerCustomer: 1, redeemedCount: 51, productCategory: null, _count: { redemptions: 51 }, redemptions: [redemption('preview')] }] });
        historyRequests.push(url);
        if (!url.searchParams.has('cursor')) return fulfill(route, { redemptions: [redemption('new')], hasMore: true, nextCursor: 'new' });
        attempts += 1;
        return attempts === 1 ? fulfill(route, { error: 'History temporarily unavailable' }, 503) : fulfill(route, { redemptions: [redemption('old')], hasMore: false, nextCursor: null });
      });
      await page.goto(`${origin}?discounts`, { waitUntil: 'domcontentloaded' });
      await browserExpect(page.getByText('WELCOME10', { exact: true })).toBeVisible({ timeout: initialRenderTimeout });
      await page.getByRole('button', { name: 'Archived', exact: true }).click();
      await browserExpect(page.getByText('WELCOME10', { exact: true })).toBeVisible();
      expect(historyRequests).toHaveLength(0);
      await page.getByText('Recorded uses and reservations (51)', { exact: true }).click();
      await browserExpect(page.getByText('Trader new', { exact: true })).toBeVisible();
      await page.getByRole('button', { name: 'Load older uses', exact: true }).click();
      await browserExpect(page.getByRole('alert').filter({ hasText: 'History temporarily unavailable' })).toBeVisible();
      await page.getByRole('button', { name: 'Retry', exact: true }).click();
      await browserExpect(page.getByText('Trader old', { exact: true })).toBeVisible();
      await browserExpect(page.getByText('Trader new', { exact: true })).toBeVisible();
      expect(historyRequests.map((url) => url.searchParams.get('codeId'))).toEqual(['code-1', 'code-1', 'code-1']);
      expect(historyRequests[2].searchParams.get('cursor')).toBe('new');
    } finally { await page.close(); }
  });
});
