import { beforeEach, describe, expect, it, vi } from 'vitest';

const database = vi.hoisted(() => {
  const tx = {
    user: { findUnique: vi.fn() },
    product: { findUnique: vi.fn() },
    order: { create: vi.fn() },
    evaluation: { create: vi.fn() },
  };
  return { tx, $transaction: vi.fn() };
});

vi.mock('@/lib/prisma', () => ({ getPrisma: () => database }));

import { createEvaluation } from '@/lib/evaluations/activation';

const unpublishedProduct = {
  id: 'product-1',
  isPublished: false,
  stages: [],
};

describe('evaluation enrollment availability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    database.$transaction.mockImplementation((callback) => callback(database.tx));
    database.tx.user.findUnique.mockResolvedValue({ id: 'customer-1', name: 'Test Trader', email: 'trader@example.test', emailVerified: new Date() });
    database.tx.product.findUnique.mockResolvedValue(unpublishedProduct);
  });

  it('does not create an order for a program whose terms are not published', async () => {

    const result = await createEvaluation({ customerId: 'customer-1', productId: 'product-1' });

    expect(result).toMatchObject({ success: false, error: expect.stringMatching(/confirmed checkout/i) });
    expect(database.tx.order.create).not.toHaveBeenCalled();
    expect(database.tx.evaluation.create).not.toHaveBeenCalled();
  });
});
