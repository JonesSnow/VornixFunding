import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(), getUserIdFromSession: vi.fn(), getUserRoleFromSession: vi.fn(), grantReferralReward: vi.fn(),
  tx: { referralReward: { findUnique: vi.fn(), updateMany: vi.fn() }, auditLog: { create: vi.fn() } },
  transaction: vi.fn(),
}));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession, getUserRoleFromSession: mocks.getUserRoleFromSession }));
vi.mock('@/lib/referrals/fulfillment', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/referrals/fulfillment')>();
  return { ...actual, grantReferralReward: mocks.grantReferralReward };
});
vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: vi.fn() }));

import { POST } from '@/app/api/admin/referrals/route';
import { ReferralGrantError } from '@/lib/referrals/fulfillment';

const request = (body: unknown) => new NextRequest('http://localhost/api/admin/referrals', {
  method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' },
});
beforeEach(() => {
  vi.resetAllMocks();
  mocks.getUserIdFromSession.mockResolvedValue('admin-1');
  mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
  mocks.getPrisma.mockReturnValue({ $transaction: mocks.transaction });
  mocks.transaction.mockImplementation((callback) => callback(mocks.tx));
  mocks.tx.referralReward.findUnique.mockResolvedValue({ id: 'reward-1', status: 'ELIGIBLE', grantedOrderId: null, grantedAt: null });
  mocks.tx.referralReward.updateMany.mockResolvedValue({ count: 1 });
  mocks.grantReferralReward.mockResolvedValue({ reward: { id: 'reward-1', status: 'GRANTED', grantedOrderId: 'order-1' },
    order: { id: 'order-1', status: 'PAID', evaluationId: null } });
});

describe('admin referral grant and review', () => {
  it('authenticates before allowing a grant', async () => {
    mocks.getUserIdFromSession.mockResolvedValue(null);
    expect((await POST(request({ rewardId: 'reward-1', action: 'GRANT' }))).status).toBe(401);
    expect(mocks.grantReferralReward).not.toHaveBeenCalled();
  });

  it.each(['CUSTOMER', 'SUPPORT', 'RISK_ANALYST', 'VIEWER'])('denies grants to %s', async (role) => {
    mocks.getUserRoleFromSession.mockResolvedValue(role);
    expect((await POST(request({ rewardId: 'reward-1', action: 'GRANT' }))).status).toBe(403);
    expect(mocks.grantReferralReward).not.toHaveBeenCalled();
  });

  it.each(['ADMIN', 'SUPER_ADMIN'])('grants as %s using the server actor, product, key and owner', async (role) => {
    mocks.getUserRoleFromSession.mockResolvedValue(role);
    const response = await POST(request({ rewardId: 'reward-1', action: 'GRANT', adminId: 'forged-admin', customerId: 'other', productId: 'other', idempotencyKey: 'forged' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ reward: { status: 'GRANTED' }, order: { status: 'PAID' } });
    expect(mocks.grantReferralReward).toHaveBeenCalledWith({ rewardId: 'reward-1', adminId: 'admin-1' });
  });

  it.each([null, [], {}, { rewardId: 5, action: 'GRANT' }, { rewardId: ' ', action: 'GRANT' },
    { rewardId: 'r'.repeat(101), action: 'GRANT' }, { rewardId: 'reward-1', status: 'GRANTED' },
    { rewardId: 'reward-1', action: 'DELETE' }, { rewardId: 'reward-1', action: 'GRANT', status: 'REJECTED' }])(
    'rejects malformed or ambiguous decisions: %j', async (body) => {
      expect((await POST(request(body))).status).toBe(400);
      expect(mocks.grantReferralReward).not.toHaveBeenCalled();
    });

  it('maps a known grant conflict without hiding it behind a database error', async () => {
    mocks.grantReferralReward.mockRejectedValue(new ReferralGrantError('NOT_ELIGIBLE', 'More active members required.'));
    const response = await POST(request({ rewardId: 'reward-1', action: 'GRANT' }));
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'NOT_ELIGIBLE' });
  });

  it('does not expose internal grant failures', async () => {
    mocks.grantReferralReward.mockRejectedValue(new Error('private database details'));
    const response = await POST(request({ rewardId: 'reward-1', action: 'GRANT' }));
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toContain('private');
  });

  it('preserves rejection review and audit with a guarded write', async () => {
    const response = await POST(request({ rewardId: 'reward-1', status: 'REJECTED', reason: 'Duplicate Telegram accounts' }));
    expect(response.status).toBe(200);
    expect(mocks.tx.referralReward.updateMany).toHaveBeenCalledWith({
      where: { id: 'reward-1', status: 'ELIGIBLE', grantedOrderId: null, grantedAt: null }, data: { status: 'REJECTED' },
    });
    expect(mocks.tx.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'REVIEW_REFERRAL_REWARD' }) }));
    expect(mocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: 'Serializable' });
  });

  it('cannot reject or restore a reward once its order has been linked', async () => {
    mocks.tx.referralReward.findUnique.mockResolvedValue({ id: 'reward-1', status: 'ELIGIBLE', grantedOrderId: 'order-1' });
    const response = await POST(request({ rewardId: 'reward-1', status: 'REJECTED', reason: 'Duplicate Telegram accounts' }));
    expect(response.status).toBe(409);
    expect(mocks.tx.referralReward.updateMany).not.toHaveBeenCalled();
  });

  it('cannot overwrite a grant that wins a concurrent review', async () => {
    mocks.tx.referralReward.updateMany.mockResolvedValue({ count: 0 });
    const response = await POST(request({ rewardId: 'reward-1', status: 'REJECTED', reason: 'Duplicate Telegram accounts' }));
    expect(response.status).toBe(409);
    expect(mocks.tx.auditLog.create).not.toHaveBeenCalled();
  });
});
