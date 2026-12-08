import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  userId: vi.fn(), role: vi.fn(),
  db: { user: { count: vi.fn() }, evaluation: { count: vi.fn() }, reward: { count: vi.fn() }, violation: { count: vi.fn() } },
}));
vi.mock('@/lib/prisma', () => ({ getPrisma: () => mocks.db, getUserIdFromSession: mocks.userId, getUserRoleFromSession: mocks.role }));
import { GET } from '@/app/api/admin/dashboard/route';

describe('actual admin dashboard route', () => {
  const request = () => new NextRequest('http://127.0.0.1/api/admin/dashboard');
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.userId.mockResolvedValue('admin-1');
    mocks.role.mockResolvedValue('SUPER_ADMIN');
    mocks.db.user.count.mockResolvedValue(4);
    mocks.db.evaluation.count.mockImplementation(async (query?: { where: { status: string } }) => query ? 1 : 3);
    mocks.db.reward.count.mockResolvedValue(2);
    mocks.db.violation.count.mockResolvedValue(5);
  });
  it('reads persisted counts only after authenticating an admin', async () => {
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ stats: { users: 4, evaluations: 3, activeEvaluations: 1, passedEvaluations: 1, failedEvaluations: 1, pendingRewards: 2, violations: 5 } });
    expect(mocks.db.user.count).toHaveBeenCalledWith({ where: { role: 'CUSTOMER' } });
  });
  it('rejects a missing or revoked session before accessing records', async () => {
    mocks.userId.mockResolvedValue(null);
    expect((await GET(request())).status).toBe(401);
    expect(mocks.db.user.count).not.toHaveBeenCalled();
  });
  it.each(['CUSTOMER', 'SUPPORT', 'RISK_ANALYST', 'VIEWER'])('rejects %s before accessing records', async (role) => {
    mocks.role.mockResolvedValue(role);
    expect((await GET(request())).status).toBe(403);
    expect(mocks.db.user.count).not.toHaveBeenCalled();
  });
});
