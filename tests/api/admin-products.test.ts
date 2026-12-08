import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  isMockModeEnabled: vi.fn(),
  updateProductDraft: vi.fn(),
  setProductPublished: vi.fn(),
  validateCreateProductInput: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
  isMockModeEnabled: mocks.isMockModeEnabled,
}));

vi.mock('@/lib/products/management', () => ({
  createProduct: vi.fn(),
  getProducts: vi.fn(),
  updateProductDraft: mocks.updateProductDraft,
  setProductPublished: mocks.setProductPublished,
  validateCreateProductInput: mocks.validateCreateProductInput,
}));

import { PATCH, PUT } from '@/app/api/admin/products/route';

function request(body: unknown, method = 'PATCH') {
  return new NextRequest('http://127.0.0.1/api/admin/products', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin product publication', () => {
  beforeEach(() => {
    mocks.getPrisma.mockReturnValue({});
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('SUPER_ADMIN');
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.setProductPublished.mockReset();
    mocks.updateProductDraft.mockReset();
    mocks.validateCreateProductInput.mockReset();
  });

  it('requires an explicit approved-terms confirmation at the API boundary', async () => {
    const response = await PATCH(request({ id: 'p-1', isPublished: true }));

    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: 'Confirm approved programme terms before publishing' });
    expect(mocks.setProductPublished).not.toHaveBeenCalled();
  });

  it('passes the authenticated Super Admin identity and approval confirmation into the publication service', async () => {
    mocks.setProductPublished.mockResolvedValue({ success: true, product: { id: 'p-1', isPublished: true } });

    const response = await PATCH(request({ id: 'p-1', isPublished: true, termsApproved: true }));

    expect(response.status).toBe(200);
    expect(mocks.setProductPublished).toHaveBeenCalledWith({
      id: 'p-1', published: true, adminId: 'admin-1', termsApproved: true,
    });
  });

  it('keeps publication restricted to Super Admins', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');

    const response = await PATCH(request({ id: 'p-1', isPublished: true, termsApproved: true }));

    expect(response.status).toBe(403);
    expect(mocks.setProductPublished).not.toHaveBeenCalled();
  });

  it('rejects a draft update without its product ID', async () => {
    const response = await PUT(request({ name: 'Pro 25K' }, 'PUT'));

    expect(response.status).toBe(400);
    expect(mocks.updateProductDraft).not.toHaveBeenCalled();
  });

  it('allows an administrator to submit a validated draft update', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.validateCreateProductInput.mockReturnValue({ valid: true });
    mocks.updateProductDraft.mockResolvedValue({ success: true, product: { id: 'p-1', isPublished: false } });
    const product = {
      name: 'Pro 25K', category: 'PRO', size: 'K25', currency: 'USD', price: 39,
      profitTarget: 8, dailyDrawdown: 4, maxLoss: 8, rewardShare: 75, stages: [],
    };

    const response = await PUT(request({ id: 'p-1', ...product }, 'PUT'));

    expect(response.status).toBe(200);
    expect(mocks.validateCreateProductInput).toHaveBeenCalledWith(product);
    expect(mocks.updateProductDraft).toHaveBeenCalledWith({ id: 'p-1', adminId: 'admin-1', product });
  });
});
