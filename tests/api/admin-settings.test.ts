import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  database: { systemSetting: { findMany: vi.fn(), upsert: vi.fn() }, $transaction: vi.fn() },
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => mocks.database,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { GET, POST } from '@/app/api/admin/settings/route';

function request(method: 'GET' | 'POST') {
  return new NextRequest('http://127.0.0.1/api/admin/settings', {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(method === 'POST' ? { body: JSON.stringify({ key: 'dailyLossDefault', value: '5' }) } : {}),
  });
}

describe('global system settings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('SUPER_ADMIN');
  });

  it('does not expose retired global defaults', async () => {
    const response = await GET(request('GET'));
    expect(response.status).toBe(409);
    expect(mocks.database.systemSetting.findMany).not.toHaveBeenCalled();
  });

  it('does not persist rules that are not connected to approved risk enforcement', async () => {
    const response = await POST(request('POST'));
    expect(response.status).toBe(409);
    expect(mocks.database.systemSetting.upsert).not.toHaveBeenCalled();
    expect(mocks.database.$transaction).not.toHaveBeenCalled();
  });
});
