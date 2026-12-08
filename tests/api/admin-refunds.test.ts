import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  queueCustomerEmail: vi.fn(),
  deliverEmailOutboxMessage: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/email/outbox', () => ({
  queueCustomerEmail: mocks.queueCustomerEmail,
  deliverEmailOutboxMessage: mocks.deliverEmailOutboxMessage,
}));

import { GET } from '@/app/api/admin/refunds/route';
import { UserRole } from '@/types';

const record = {
  id: 'refund-1',
  paymentId: 'payment-1',
  orderId: 'order-1',
  amount: 45,
  reason: 'The purchased service was not delivered.',
  status: 'PENDING',
  createdAt: new Date('2026-11-16T10:00:00.000Z'),
  processedAt: null,
  payment: {
    id: 'payment-1', status: 'COMPLETED', provider: 'NOWPAYMENTS', payAmount: '45.00', payCurrency: 'USDT', network: 'TRC20',
    order: {
      id: 'order-1', amount: 45, currency: 'USD',
      product: { name: 'Two step', size: '$10,000', category: 'EVALUATION' },
      customer: { id: 'customer-1', name: 'Trader', email: 'trader@example.test' },
    },
  },
};

const tx = {
  refund: {
    findMany: vi.fn(),
    updateMany: vi.fn(),
    findUnique: vi.fn(),
  },
  auditLog: { create: vi.fn() },
};

function request(method: string, body?: unknown, url = 'http://127.0.0.1/api/admin/refunds') {
  return new NextRequest(url, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('admin-1');
  mocks.getUserRoleFromSession.mockResolvedValue(UserRole.ADMIN);
  mocks.queueCustomerEmail.mockResolvedValue('email-refund-1');
  mocks.deliverEmailOutboxMessage.mockResolvedValue('sent');
  tx.refund.findMany.mockResolvedValue([record]);
  tx.refund.updateMany.mockResolvedValue({ count: 1 });
  tx.refund.findUnique.mockResolvedValue(record);
  tx.auditLog.create.mockResolvedValue({});
  mocks.getPrisma.mockReturnValue({
    refund: tx.refund,
    $transaction: vi.fn((callback) => callback(tx)),
  });
});

describe('GET /api/admin/refunds', () => {
  it('requires an administrator', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue(UserRole.CUSTOMER);

    const response = await GET(request('GET'));

    expect(response.status).toBe(403);
  });

  it('returns the review queue with customer, order and payment context', async () => {
    const response = await GET(request('GET', undefined, 'http://127.0.0.1/api/admin/refunds?status=PENDING'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.refunds).toHaveLength(1);
    expect(body.refunds[0]).toMatchObject({
      id: 'refund-1', amount: 45, createdAt: '2026-11-16T10:00:00.000Z',
      payment: { order: { customer: { email: 'trader@example.test' }, product: { name: 'Two step' } } },
    });
    expect(tx.refund.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'PENDING' },
      include: expect.objectContaining({ payment: expect.any(Object) }),
    }));
    expect(body.nextCursor).toBeNull();
  });

  it('provides a stable next cursor instead of hiding requests beyond the page limit', async () => {
    tx.refund.findMany.mockResolvedValue(Array.from({ length: 101 }, (_, index) => ({
      ...record, id: `refund-${index}`, createdAt: new Date(Date.UTC(2026, 10, 16, 10, 0, index)),
    })));

    const response = await GET(request('GET'));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.refunds).toHaveLength(100);
    expect(body.hasMore).toBe(true);
    expect(body.nextCursor).toBe('refund-99');
    expect(tx.refund.findMany).toHaveBeenCalledWith(expect.objectContaining({
      take: 101,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    }));
  });

  it('uses the supplied cursor to load the next batch', async () => {
    const response = await GET(request('GET', undefined, 'http://127.0.0.1/api/admin/refunds?status=PENDING&cursor=refund-99'));

    expect(response.status).toBe(200);
    expect(tx.refund.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { status: 'PENDING' },
      cursor: { id: 'refund-99' },
      skip: 1,
    }));
  });
});

