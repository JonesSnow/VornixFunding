import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  getPrisma: vi.fn(),
  assignAccountToEvaluation: vi.fn(),
  activateEvaluation: vi.fn(),
  getEvaluationById: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
  getPrisma: mocks.getPrisma,
}));
vi.mock('@/lib/evaluations/activation', () => ({
  assignAccountToEvaluation: mocks.assignAccountToEvaluation,
  activateEvaluation: mocks.activateEvaluation,
  getEvaluationById: mocks.getEvaluationById,
}));

import { POST } from '@/app/api/v1/evaluations/route';

function request(body: unknown) {
  return new NextRequest('http://127.0.0.1/api/v1/evaluations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('customer evaluation order requests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserIdFromSession.mockResolvedValue('customer-1');
    mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');
  });

  it('requires a signed-in customer before creating a request', async () => {
    mocks.getUserIdFromSession.mockResolvedValue(null);

    const response = await POST(request({ productId: 'product-1' }));

    expect(response.status).toBe(401);
  });

  it('closes unpaid evaluation requests and directs customers to crypto checkout', async () => {
    const response = await POST(request({ productId: 'product-1' }));
    const body = await response.json();

    expect(response.status).toBe(410);
    expect(body).toMatchObject({ checkout: '/customer/checkout' });
    expect(body.error).toMatch(/crypto checkout/i);
    expect(JSON.stringify(body)).not.toContain('evaluation-1');
  });

  it('does not allow an administrator to submit a customer order request', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('SUPER_ADMIN');

    const response = await POST(request({ productId: 'product-1' }));

    expect(response.status).toBe(403);
  });
});
