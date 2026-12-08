import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(), getUserIdFromSession: vi.fn(), getUserRoleFromSession: vi.fn(),
  user: { findUnique: vi.fn(), count: vi.fn(), findMany: vi.fn() },
  referralCampaign: { findUnique: vi.fn() }, telegramInvite: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn() },
  telegramJoin: { count: vi.fn() }, referralReward: { findMany: vi.fn() }, product: { findMany: vi.fn() }, order: { findMany: vi.fn() },
}));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession, getUserRoleFromSession: mocks.getUserRoleFromSession }));
vi.mock('@/lib/referrals/fulfillment', () => ({ grantReferralReward: vi.fn(), ReferralGrantError: class extends Error {} }));

import { GET as customerGET } from '@/app/api/customer/referrals/route';
import { GET as adminGET } from '@/app/api/admin/referrals/route';

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getPrisma.mockReturnValue(mocks);
  mocks.getUserIdFromSession.mockResolvedValue('customer-1');
  mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');
  mocks.user.findUnique.mockResolvedValue({ referralCode: 'INVITE123', emailVerified: new Date() });
  mocks.user.findMany.mockResolvedValue([]);
  mocks.user.count.mockResolvedValue(0);
  mocks.telegramInvite.count.mockResolvedValue(0);
  mocks.telegramInvite.findMany.mockResolvedValue([]);
  mocks.telegramJoin.count.mockResolvedValue(0);
  mocks.telegramInvite.findUnique.mockResolvedValue(null);
  mocks.product.findMany.mockResolvedValue([]);
  mocks.referralCampaign.findUnique.mockResolvedValue(null);
  mocks.referralReward.findMany.mockResolvedValue([{ id: 'reward-1', ownerId: 'customer-1', milestone: 10, status: 'GRANTED',
    grantedOrderId: 'order-1', grantedAt: new Date(), earnedAt: new Date() }]);
  mocks.order.findMany.mockResolvedValue([{ id: 'order-1', customerId: 'customer-1', status: 'PAID', payments: [], evaluation: null }]);
});

describe('referral fulfillment visibility', () => {
  it('shows the customer a queued order and scopes the lookup to that customer', async () => {
    const response = await customerGET(new NextRequest('http://localhost/api/customer/referrals'));
    expect(response.status).toBe(200);
    expect((await response.json()).rewards[0].order).toEqual({ id: 'order-1', status: 'PAID', evaluationId: null });
    expect(mocks.order.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['order-1'] }, customerId: 'customer-1' });
  });

  it('shows an assigned evaluation without exposing payment payloads or MT5 credentials', async () => {
    mocks.order.findMany.mockResolvedValue([{ id: 'order-1', customerId: 'customer-1', status: 'FULFILLED', evaluation: { id: 'evaluation-1' } }]);
    const response = await customerGET(new NextRequest('http://localhost/api/customer/referrals'));
    expect((await response.json()).rewards[0].order).toEqual({ id: 'order-1', status: 'FULFILLED', evaluationId: 'evaluation-1' });
    expect(mocks.order.findMany.mock.calls[0][0].select).toEqual({ id: true, status: true, evaluation: { select: { id: true } } });
  });

  it('does not manufacture fulfillment for a dangling grant reference', async () => {
    mocks.order.findMany.mockResolvedValue([]);
    const response = await customerGET(new NextRequest('http://localhost/api/customer/referrals'));
    expect((await response.json()).rewards[0].order).toBeNull();
  });

  it('shows admins the current fulfillment status and checks that the linked owner matches', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    const response = await adminGET(new NextRequest('http://localhost/api/admin/referrals'));
    expect(response.status).toBe(200);
    expect((await response.json()).rewards[0].order).toEqual({ id: 'order-1', status: 'PAID', evaluationId: null });
    mocks.order.findMany.mockResolvedValue([{ id: 'order-1', customerId: 'other-customer', status: 'FULFILLED', payments: [], evaluation: { id: 'private-evaluation' } }]);
    const mismatched = await adminGET(new NextRequest('http://localhost/api/admin/referrals'));
    expect((await mismatched.json()).rewards[0].order).toBeNull();
  });
});
