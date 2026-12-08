import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
}));

import { GET } from '@/app/api/customer/evaluations/route';

function record(paymentStatus?: string) {
  return {
    id: 'evaluation-1', status: 'PENDING', currentStage: 'ONE', currentBalance: '5000', startingBalance: '5000',
    phase: 'EVALUATION', startDate: null, completionDate: null, allocations: [],
    product: { category: 'BEGINNER', size: 'K5', currency: 'USD', stages: [{ stage: 'ONE', target: '5' }] },
    account: null,
    order: {
      id: 'order-1', status: paymentStatus === 'COMPLETED' ? 'FULFILLED' : 'PENDING', amount: '7', currency: 'USD',
      discountRedemption: null,
      payments: paymentStatus ? [{ status: paymentStatus }] : [],
    },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('customer-1');
  mocks.getPrisma.mockReturnValue({ evaluation: { findMany: mocks.findMany } });
});

describe('customer evaluation purchase history', () => {
  it('returns the confirmed provider payment state for an assigned evaluation', async () => {
    mocks.findMany.mockResolvedValue([record('COMPLETED')]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/customer/evaluations'));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ evaluations: [{ order: { status: 'FULFILLED', paymentStatus: 'COMPLETED' } }] });
  });

  it('does not label a missing payment record as unpaid', async () => {
    mocks.findMany.mockResolvedValue([record()]);

    const response = await GET(new NextRequest('http://127.0.0.1/api/customer/evaluations'));

    expect(await response.json()).toMatchObject({ evaluations: [{ order: { paymentStatus: 'NOT_CREATED' } }] });
  });
});
