import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  userId: vi.fn(), role: vi.fn(), prisma: vi.fn(),
  tickets: vi.fn(), payments: vi.fn(), redemptions: vi.fn(), code: vi.fn(), codes: vi.fn(), count: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ getUserIdFromSession: mocks.userId, getUserRoleFromSession: mocks.role, getPrisma: mocks.prisma }));
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: vi.fn(), deliverEmailOutboxMessage: vi.fn() }));
vi.mock('@/lib/notifications/queue', () => ({ queueCustomerNotification: vi.fn() }));

import { GET as support } from '@/app/api/admin/support/route';
import { GET as payments } from '@/app/api/admin/payments/route';
import { GET as discounts } from '@/app/api/admin/discount-codes/route';

const request = (path: string) => new NextRequest(`http://localhost/api/admin/${path}`);
const customer = { id: 'customer-1', name: 'Trader', email: 'trader@example.invalid' };
const payment = (id: string) => ({
  id, status: 'COMPLETED', amount: '7', currency: 'USD', provider: 'PROMO_CODE', providerPayload: null,
  payAmount: null, createdAt: new Date('2026-11-01T00:00:00Z'),
  order: { id: `order-${id}`, status: 'PAID', reservedAccountId: null, customer, product: { name: 'Beginner', size: 'K5', category: 'BEGINNER' } },
});

beforeEach(() => {
  vi.resetAllMocks();
  mocks.userId.mockResolvedValue('admin-1');
  mocks.role.mockResolvedValue('ADMIN');
  mocks.prisma.mockReturnValue({
    supportTicket: { findMany: mocks.tickets }, payment: { findMany: mocks.payments },
    discountCode: { findUnique: mocks.code, findMany: mocks.codes },
    discountRedemption: { findMany: mocks.redemptions }, order: { count: mocks.count },
  });
  mocks.tickets.mockResolvedValue([]);
  mocks.payments.mockResolvedValue([]);
  mocks.redemptions.mockResolvedValue([]);
  mocks.codes.mockResolvedValue([]);
  mocks.code.mockResolvedValue({ id: 'code-1' });
  mocks.count.mockResolvedValue(3);
});

const histories = [
  { name: 'support', get: support, path: 'support', find: mocks.tickets, key: 'tickets', size: 100, date: 'updatedAt', row: (id: string) => ({ id, customer }) },
  { name: 'payments', get: payments, path: 'payments', find: mocks.payments, key: 'payments', size: 50, date: 'createdAt', row: payment },
  { name: 'discount redemptions', get: discounts, path: 'discount-codes?codeId=code-1', find: mocks.redemptions, key: 'redemptions', size: 50, date: 'redeemedAt', row: (id: string) => ({ id, codeId: 'code-1', customer }) },
];

describe.each(histories)('$name pagination', ({ get, path, find, key, size, date, row }) => {
  const url = (params: string) => `${path}${path.includes('?') ? '&' : '?'}${params}`;

  it('keeps the legacy page size and exposes a cursor past the former cap', async () => {
    find.mockResolvedValue(Array.from({ length: size + 1 }, (_, i) => row(`record-${i}`)));
    const response = await get(request(path));
    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body[key]).toHaveLength(size);
    expect(body.hasMore).toBe(true);
    expect(body.nextCursor).toBe(`record-${size - 1}`);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ take: size + 1, orderBy: [{ [date]: 'desc' }, { id: 'desc' }] }));
  });

  it.each([0, 2])('ends a page of %i records without an unnecessary next cursor', async (length) => {
    find.mockResolvedValue(Array.from({ length }, (_, i) => row(`record-${i}`)));
    const response = await get(request(url('limit=2')));
    expect(await response.json()).toMatchObject({ [key]: expect.any(Array), hasMore: false, nextCursor: null });
  });

  it('uses the last returned record, not the lookahead, for the next page', async () => {
    find.mockResolvedValueOnce([row('record-3'), row('record-2'), row('record-1')]).mockResolvedValueOnce([row('record-1')]);
    const first = await (await get(request(url('limit=2')))).json();
    const second = await (await get(request(url(`limit=2&cursor=${first.nextCursor}`)))).json();
    expect([...first[key], ...second[key]].map((item: { id: string }) => item.id)).toEqual(['record-3', 'record-2', 'record-1']);
    expect(second).toMatchObject({ hasMore: false, nextCursor: null });
    expect(find).toHaveBeenLastCalledWith(expect.objectContaining({ cursor: { id: 'record-2' }, skip: 1, take: 3 }));
  });

  it.each(['limit=0', 'limit=-1', 'limit=101', 'limit=1.5', 'limit=abc', 'limit=', 'limit=1e2', 'limit=9007199254740992', 'cursor=', 'cursor=%20', `cursor=${'x'.repeat(81)}`])('rejects invalid pagination: %s', async (params) => {
    expect((await get(request(url(params)))).status).toBe(400);
    expect(find).not.toHaveBeenCalled();
  });

  it('allows the maximum page size but fetches only one extra record', async () => {
    expect((await get(request(url('limit=100')))).status).toBe(200);
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ take: 101 }));
  });

  it('authenticates before validating pagination or accessing history', async () => {
    mocks.userId.mockResolvedValue(null);
    expect((await get(request(url('limit=0')))).status).toBe(401);
    expect(find).not.toHaveBeenCalled();
    expect(mocks.prisma).not.toHaveBeenCalled();
  });

  it('rejects customer access to later pages', async () => {
    mocks.role.mockResolvedValue('CUSTOMER');
    expect((await get(request(url('cursor=record-2')))).status).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });

  it('returns a recoverable error when a history read fails', async () => {
    find.mockRejectedValue(new Error('private database diagnostic'));
    const response = await get(request(url('cursor=record-2')));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain('private database diagnostic');
  });
});

it('preserves support filters and support-staff access on subsequent pages', async () => {
  mocks.role.mockResolvedValue('SUPPORT');
  expect((await support(request('support?status=CLOSED&priority=HIGH&cursor=ticket-100'))).status).toBe(200);
  expect(mocks.tickets).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'CLOSED', priority: 'HIGH' }, cursor: { id: 'ticket-100' } }));
});

it('preserves payment preparation filtering and its global count', async () => {
  const response = await payments(request('payments?status=PREPARATION&limit=1&cursor=payment-50'));
  expect(await response.json()).toMatchObject({ payments: [], preparationCount: 3 });
  expect(mocks.payments).toHaveBeenCalledWith(expect.objectContaining({ where: { status: 'COMPLETED', order: { status: 'PAID' } }, cursor: { id: 'payment-50' } }));
});

it('scopes redemption pages to the requested code, including archived codes', async () => {
  expect((await discounts(request('discount-codes?codeId=code-1&archived=1&cursor=redemption-50'))).status).toBe(200);
  expect(mocks.redemptions).toHaveBeenCalledWith(expect.objectContaining({ where: { codeId: 'code-1' }, cursor: { id: 'redemption-50' } }));
  expect(mocks.codes).not.toHaveBeenCalled();
});

it.each(['', ' ', 'x'.repeat(81)])('rejects an invalid redemption code identifier', async (codeId) => {
  expect((await discounts(request(`discount-codes?codeId=${encodeURIComponent(codeId)}`))).status).toBe(400);
  expect(mocks.redemptions).not.toHaveBeenCalled();
});

it('returns 404 for a nonexistent redemption code', async () => {
  mocks.code.mockResolvedValue(null);
  expect((await discounts(request('discount-codes?codeId=missing'))).status).toBe(404);
  expect(mocks.redemptions).not.toHaveBeenCalled();
});

it('leaves the normal discount register response and embedded history unchanged', async () => {
  mocks.codes.mockResolvedValue([{ id: 'code-1', redemptions: [] }]);
  const response = await discounts(request('discount-codes?archived=1'));
  expect(await response.json()).toEqual({ codes: [{ id: 'code-1', redemptions: [] }] });
  expect(mocks.codes).toHaveBeenCalledWith(expect.objectContaining({ where: { archivedAt: { not: null } }, take: 200, include: expect.objectContaining({ redemptions: expect.objectContaining({ take: 50 }) }) }));
  expect(mocks.redemptions).not.toHaveBeenCalled();
});
