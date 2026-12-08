import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const database = {
    discountCode: { findMany: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn(), delete: vi.fn() },
    auditLog: { create: vi.fn() },
    $transaction: vi.fn(),
  };
  return { database, getUserIdFromSession: vi.fn(), getUserRoleFromSession: vi.fn() };
});

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => mocks.database,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));

import { DELETE, GET, PATCH, POST } from '@/app/api/admin/discount-codes/route';

function request(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown) {
  return new NextRequest('http://127.0.0.1/api/admin/discount-codes', {
    method,
    headers: { 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe('admin discount-code management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.database.discountCode.findMany.mockResolvedValue([]);
    mocks.database.$transaction.mockImplementation((callback: (tx: typeof mocks.database) => unknown) => callback(mocks.database));
  });

  it('blocks customers from viewing discounts', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');

    const response = await GET(request('GET'));

    expect(response.status).toBe(403);
    expect(mocks.database.discountCode.findMany).not.toHaveBeenCalled();
  });

  it('requires an authenticated session before showing discount records', async () => {
    mocks.getUserIdFromSession.mockResolvedValue(null);

    const response = await GET(request('GET'));

    expect(response.status).toBe(401);
    expect(mocks.database.discountCode.findMany).not.toHaveBeenCalled();
  });

  it('creates a normalized inactive code and audits the change', async () => {
    mocks.database.discountCode.create.mockResolvedValue({ id: 'code-1', code: 'WELCOME10', kind: 'PERCENTAGE', value: '10.00', isActive: false, maxRedemptions: null, maxRedemptionsPerCustomer: 1, productCategory: null, startsAt: null, expiresAt: null });

    const response = await POST(request('POST', { code: ' welcome10 ', kind: 'PERCENTAGE', value: 10 }));

    expect(response.status).toBe(201);
    expect(mocks.database.discountCode.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ code: 'WELCOME10', isActive: false, createdById: 'admin-1' }),
    }));
    expect(mocks.database.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'CREATE_DISCOUNT_CODE', resourceId: 'code-1' }),
    }));
  });

  it('rejects invalid terms without writing to the database', async () => {
    const response = await POST(request('POST', { code: 'BAD', kind: 'PERCENTAGE', value: 101 }));

    expect(response.status).toBe(400);
    expect(mocks.database.discountCode.create).not.toHaveBeenCalled();
  });

  it('activates and deactivates a code with an audit record', async () => {
    mocks.database.discountCode.findUnique
      .mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: false })
      .mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: true });
    mocks.database.discountCode.update
      .mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: true })
      .mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: false });

    const activated = await PATCH(request('PATCH', { id: 'code-1', isActive: true }));

    expect(activated.status).toBe(200);
    expect(mocks.database.discountCode.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'code-1' }, data: { isActive: true } }));
    expect(mocks.database.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'ACTIVATE_DISCOUNT_CODE', resourceId: 'code-1' }),
    }));

    const deactivated = await PATCH(request('PATCH', { id: 'code-1', isActive: false }));
    expect(deactivated.status).toBe(200);
    expect(mocks.database.discountCode.update).toHaveBeenLastCalledWith(expect.objectContaining({ where: { id: 'code-1' }, data: { isActive: false, showPublicly: false } }));
    expect(mocks.database.auditLog.create).toHaveBeenLastCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'DEACTIVATE_DISCOUNT_CODE', resourceId: 'code-1' }),
    }));
  });

  it('keeps new codes private and only publishes an active code by explicit admin action', async () => {
    mocks.database.discountCode.create.mockResolvedValue({ id: 'code-1', code: 'WELCOME10', kind: 'PERCENTAGE', value: '10.00', isActive: false, showPublicly: false, maxRedemptions: null, maxRedemptionsPerCustomer: 1, productCategory: null, startsAt: null, expiresAt: null });
    await POST(request('POST', { code: 'WELCOME10', kind: 'PERCENTAGE', value: 10 }));
    expect(mocks.database.discountCode.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ showPublicly: false }) }));

    mocks.database.discountCode.findUnique.mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: false, showPublicly: false, archivedAt: null });
    const blocked = await PATCH(request('PATCH', { id: 'code-1', showPublicly: true }));
    expect(blocked.status).toBe(409);

    mocks.database.discountCode.findUnique.mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: true, showPublicly: false, archivedAt: null });
    mocks.database.discountCode.update.mockResolvedValueOnce({ id: 'code-1', code: 'WELCOME10', isActive: true, showPublicly: true });
    const published = await PATCH(request('PATCH', { id: 'code-1', showPublicly: true }));
    expect(published.status).toBe(200);
    expect(mocks.database.discountCode.update).toHaveBeenCalledWith(expect.objectContaining({ data: { showPublicly: true } }));
    expect(mocks.database.auditLog.create).toHaveBeenLastCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'PUBLISH_DISCOUNT_CODE' }) }));
  });

  it('deletes an unused code while retaining its audit record', async () => {
    mocks.database.discountCode.findUnique.mockResolvedValue({ id: 'code-1', code: 'UNUSED10', isActive: false, redeemedCount: 0, _count: { redemptions: 0 } });
    mocks.database.discountCode.delete.mockResolvedValue({ id: 'code-1' });

    const response = await DELETE(request('DELETE', { id: 'code-1' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ removed: 'deleted' });
    expect(mocks.database.discountCode.delete).toHaveBeenCalledWith({ where: { id: 'code-1' } });
    expect(mocks.database.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'DELETE_DISCOUNT_CODE', resourceId: 'code-1' }) }));
  });

  it('archives a used code and prevents reactivation without losing redemptions', async () => {
    mocks.database.discountCode.findUnique
      .mockResolvedValueOnce({ id: 'code-1', code: 'USED100', isActive: true, redeemedCount: 1, archivedAt: null, _count: { redemptions: 1 } })
      .mockResolvedValueOnce({ id: 'code-1', code: 'USED100', isActive: false, archivedAt: new Date() });
    mocks.database.discountCode.update.mockResolvedValue({ id: 'code-1', code: 'USED100', isActive: false, archivedAt: new Date() });

    const response = await DELETE(request('DELETE', { id: 'code-1' }));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ removed: 'archived' });
    expect(mocks.database.discountCode.delete).not.toHaveBeenCalled();
    expect(mocks.database.discountCode.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'code-1' }, data: expect.objectContaining({ isActive: false, archivedAt: expect.any(Date) }) }));
    expect(mocks.database.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ action: 'ARCHIVE_DISCOUNT_CODE', resourceId: 'code-1' }) }));

    const reactivate = await PATCH(request('PATCH', { id: 'code-1', isActive: true }));
    expect(reactivate.status).toBe(409);
  });

  it('blocks a customer from removing discount codes', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');
    const response = await DELETE(request('DELETE', { id: 'code-1' }));
    expect(response.status).toBe(403);
    expect(mocks.database.discountCode.delete).not.toHaveBeenCalled();
  });
});
