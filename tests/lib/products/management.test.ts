import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createProduct,
  createRuleset,
  getProductById,
  getProducts,
  setProductPublished,
  updateProductDraft,
  validateCreateProductInput,
} from '@/lib/products/management';
import { AccountSize, EvaluationStage, OverallLossType, ProductCategory } from '@/types';
import { getRulebookProduct } from '@/lib/products/rulebook';

const db = vi.hoisted(() => ({
  product: {
    findMany: vi.fn(),
    findUnique: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  auditLog: { create: vi.fn() },
  evaluation: { findFirst: vi.fn() },
  order: { findFirst: vi.fn() },
  $transaction: vi.fn(),
  stage: { create: vi.fn() },
  enabled: true,
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: () => db.enabled ? db : null,
  isMockModeEnabled: () => !db.enabled,
}));

const draft = {
  name: 'Pro 25K',
  category: ProductCategory.PRO,
  size: AccountSize.K25,
  currency: 'USD',
  price: 39,
  profitTarget: 8,
  dailyDrawdown: 5,
  maxLoss: 10,
  rewardShare: 80,
  stages: [
    {
      name: 'Stage 1',
      stage: EvaluationStage.ONE,
      target: 8,
      dailyLoss: 5,
      overallLoss: 10,
      overallLossType: OverallLossType.STATIC,
      tradingDays: 3,
    },
    {
      name: 'Stage 2',
      stage: EvaluationStage.TWO,
      target: 5,
      dailyLoss: 5,
      overallLoss: 10,
      overallLossType: OverallLossType.STATIC,
      tradingDays: 3,
    },
  ],
};

const productRow = {
  id: 'p-1',
  ...draft,
  tier: 'pro',
  isPublished: false,
  publishedAt: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-01T00:00:00Z'),
  terms: getRulebookProduct(ProductCategory.PRO, AccountSize.K25)?.terms,
  stages: draft.stages.map((stage, index) => ({
    id: `s-${index}`,
    ...stage,
    target: stage.target,
    maxLoss: stage.overallLoss,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    updatedAt: new Date('2026-01-01T00:00:00Z'),
  })),
};

describe('Product catalogue and management', () => {
  beforeEach(() => {
    db.enabled = true;
    db.product.findMany.mockReset();
    db.product.findUnique.mockReset();
    db.product.create.mockReset();
    db.product.update.mockReset();
    db.auditLog.create.mockReset();
    db.evaluation.findFirst.mockReset();
    db.evaluation.findFirst.mockResolvedValue(null);
    db.order.findFirst.mockReset();
    db.order.findFirst.mockResolvedValue(null);
    db.$transaction.mockReset();
    db.$transaction.mockImplementation(async (callback) => callback(db));
    db.stage.create.mockReset();
  });

  it('validates fully specified product terms and stages', () => {
    expect(validateCreateProductInput(draft)).toEqual({ valid: true });
    expect(validateCreateProductInput({ ...draft, price: 0 })).toMatchObject({ valid: false });
    expect(validateCreateProductInput({ ...draft, size: AccountSize.K1 })).toMatchObject({ valid: false });
  });

  it('enforces the current category sizes and exact evaluation stage structure', () => {
    expect(validateCreateProductInput({
      ...draft,
      category: ProductCategory.BEGINNER,
      size: AccountSize.K5,
      profitTarget: 5,
      dailyDrawdown: 5,
      maxLoss: 10,
      rewardShare: 80,
      stages: [5, 4, 3].map((target, index) => ({
        name: `Stage ${index + 1}`,
        stage: [EvaluationStage.ONE, EvaluationStage.TWO, EvaluationStage.THREE][index],
        target,
        dailyLoss: 5,
        overallLoss: 10,
        overallLossType: OverallLossType.STATIC,
        tradingDays: 3,
      })),
    })).toEqual({ valid: true });
    expect(validateCreateProductInput({
      ...draft,
      category: ProductCategory.BEGINNER,
      stages: [
        ...draft.stages,
        { ...draft.stages[1], stage: EvaluationStage.THREE },
        { ...draft.stages[1], stage: EvaluationStage.FOUR },
      ],
    })).toMatchObject({ valid: false });
    expect(validateCreateProductInput({ ...draft, category: ProductCategory.EXPERT, size: AccountSize.K60 })).toMatchObject({ valid: false });
    expect(validateCreateProductInput({ ...draft, category: ProductCategory.EXPERT, size: AccountSize.K100 })).toMatchObject({ valid: false });
  });

  it('accepts Direct-Funded only with no target, no stages and its separate risk limits', () => {
    expect(validateCreateProductInput({
      ...draft,
      name: 'Direct-Funded 10K',
      category: ProductCategory.DIRECT_FUNDED,
      size: AccountSize.K10,
      price: 99,
      profitTarget: null,
      dailyDrawdown: 4,
      maxLoss: 6,
      rewardShare: 70,
      stages: [],
    })).toEqual({ valid: true });
    expect(validateCreateProductInput({
      ...draft,
      category: ProductCategory.DIRECT_FUNDED,
      size: AccountSize.K10,
      profitTarget: 10,
      dailyDrawdown: 4,
      maxLoss: 6,
      rewardShare: 70,
      stages: [],
    })).toMatchObject({ valid: false });
  });

  it('returns only published records for the public catalogue request', async () => {
    db.product.findMany.mockResolvedValue([{ ...productRow, isPublished: true, publishedAt: new Date() }]);
    const products = await getProducts({ publishedOnly: true });

    expect(db.product.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { archivedAt: null, isPublished: true },
      include: { stages: { orderBy: { stage: 'asc' } } },
    }));
    expect(products[0]).toMatchObject({ id: 'p-1', price: 39, isPublished: true });
    expect(products[0].stages[0].target).toBe(8);
  });

  it('keeps archived drafts out of the active list and exposes a dedicated archive query', async () => {
    db.product.findMany.mockResolvedValue([]);
    await getProducts();
    expect(db.product.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { archivedAt: null },
    }));

    await getProducts({ archivedOnly: true });
    expect(db.product.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
      where: { archivedAt: { not: null } },
    }));
  });

  it('does not invent a catalogue when the database is unavailable', async () => {
    db.enabled = false;
    await expect(getProducts()).resolves.toEqual([]);
    await expect(getProductById('missing')).resolves.toBeNull();
    await expect(createProduct(draft)).resolves.toMatchObject({ success: false });
  });

  it('creates an unpublished draft using only the supplied terms', async () => {
    db.product.create.mockResolvedValue(productRow);
    const result = await createProduct(draft);

    expect(db.product.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        price: 39,
        profitTarget: 8,
        rewardShare: 80,
        isPublished: false,
        stages: {
          create: [
            expect.objectContaining({ stage: EvaluationStage.ONE, target: 8, tradingDays: 3 }),
            expect.objectContaining({ stage: EvaluationStage.TWO, target: 5, tradingDays: 3 }),
          ],
        },
      }),
    }));
    expect(result.success).toBe(true);
    expect(result.product?.isPublished).toBe(false);
  });

  it('creates a Direct-Funded draft with no target and no stage rows', async () => {
    const directFunded = {
      ...draft,
      name: 'Direct-Funded $10K',
      category: ProductCategory.DIRECT_FUNDED,
      size: AccountSize.K10,
      price: 99,
      profitTarget: null,
      dailyDrawdown: 4,
      maxLoss: 6,
      rewardShare: 70,
      stages: [],
    };
    db.product.create.mockResolvedValue({ ...productRow, ...directFunded, stages: [] });
    const result = await createProduct(directFunded);

    expect(result.success).toBe(true);
    expect(db.product.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        profitTarget: null,
        stages: { create: [] },
        terms: expect.anything(),
      }),
    }));
  });

  it('refuses to publish a product with missing stages', async () => {
    db.product.findUnique.mockResolvedValue({ ...productRow, stages: [] });
    const result = await setProductPublished({ id: 'p-1', published: true, adminId: 'admin-1', termsApproved: true });
    expect(result.success).toBe(false);
    expect(db.product.update).not.toHaveBeenCalled();
  });

  it('requires an explicit approved-terms confirmation before publishing', async () => {
    const result = await setProductPublished({ id: 'p-1', published: true, adminId: 'admin-1', termsApproved: false });

    expect(result).toEqual({ success: false, error: 'Confirm approved programme terms before publishing' });
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('refuses to publish a draft whose saved stage rules are incomplete', async () => {
    db.product.findUnique.mockResolvedValue({
      ...productRow,
      stages: productRow.stages.map((stage, index) => index === 0 ? { ...stage, target: 0 } : stage),
    });

    const result = await setProductPublished({ id: 'p-1', published: true, adminId: 'admin-1', termsApproved: true });

    expect(result).toEqual({ success: false, error: 'Enter valid percentage rules for Stage 1' });
    expect(db.product.update).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('publishes a complete proposal only after confirmation and writes an audit record', async () => {
    const publishedAt = new Date('2026-01-02T00:00:00Z');
    const canonical = getRulebookProduct(ProductCategory.PRO, AccountSize.K25)!;
    const finalizedDraft = {
      ...productRow, ...canonical, id: 'p-1', tier: 'pro', archivedAt: null, isPublished: false, publishedAt: null,
      stages: canonical.stages.map((stage, index) => ({ ...stage, id: `s-${index}`, maxLoss: stage.overallLoss })),
    };
    db.product.findUnique.mockResolvedValue(finalizedDraft);
    db.product.update.mockResolvedValue({ ...finalizedDraft, isPublished: true, publishedAt });
    db.auditLog.create.mockResolvedValue({ id: 'audit-1' });

    const result = await setProductPublished({ id: 'p-1', published: true, adminId: 'admin-1', termsApproved: true });

    expect(result).toMatchObject({ success: true, product: { id: 'p-1', isPublished: true } });
    expect(db.auditLog.create).toHaveBeenCalledWith({
      data: {
        userId: 'admin-1',
        actorType: 'ADMIN',
        action: 'PUBLISH_PRODUCT',
        resource: 'Product',
        resourceId: 'p-1',
        details: { termsApproved: true },
      },
    });
  });

  it('publishes Direct-Funded with finalized no-stage and payout terms', async () => {
    const canonical = getRulebookProduct(ProductCategory.DIRECT_FUNDED, AccountSize.K10)!;
    const directFunded = {
      ...productRow,
      category: ProductCategory.DIRECT_FUNDED,
      name: canonical.name,
      size: AccountSize.K10,
      price: canonical.price,
      profitTarget: null,
      dailyDrawdown: canonical.dailyDrawdown,
      maxLoss: canonical.maxLoss,
      rewardShare: canonical.rewardShare,
      terms: canonical.terms,
      archivedAt: null,
      stages: [],
    };
    db.product.findUnique.mockResolvedValue(directFunded);
    db.product.update.mockResolvedValue({ ...directFunded, isPublished: true, publishedAt: new Date() });

    const result = await setProductPublished({ id: 'p-1', published: true, adminId: 'admin-1', termsApproved: true });

    expect(result).toMatchObject({ success: true, product: { category: ProductCategory.DIRECT_FUNDED, isPublished: true, stages: [] } });
    expect(db.product.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isPublished: true }),
    }));
  });

  it('creates a ruleset as a database stage without mock success', async () => {
    const stage = { ...productRow.stages[0] };
    db.stage.create.mockResolvedValue(stage);
    const result = await createRuleset({ productId: 'p-1', ...draft.stages[0] });
    expect(result.success).toBe(true);
    expect(db.stage.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ productId: 'p-1', target: 8 }),
    }));
  });

  it('updates a private draft and replaces its stages atomically with an audit record', async () => {
    db.product.findUnique.mockResolvedValue({ isPublished: false });
    db.product.update.mockResolvedValue({ ...productRow, name: 'Pro 25K revised' });
    db.auditLog.create.mockResolvedValue({ id: 'audit-2' });

    const result = await updateProductDraft({
      id: 'p-1',
      adminId: 'admin-1',
      product: { ...draft, name: 'Pro 25K revised' },
    });

    expect(result).toMatchObject({ success: true, product: { id: 'p-1', name: 'Pro 25K revised', isPublished: false } });
    expect(db.product.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'p-1' },
      data: expect.objectContaining({
        name: 'Pro 25K revised',
        isPublished: false,
        stages: expect.objectContaining({
          deleteMany: {},
          create: [
            expect.objectContaining({ stage: EvaluationStage.ONE, target: 8 }),
            expect.objectContaining({ stage: EvaluationStage.TWO, target: 5 }),
          ],
        }),
      }),
    }));
    expect(db.auditLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ userId: 'admin-1', action: 'UPDATE_PRODUCT_DRAFT', resourceId: 'p-1' }),
    }));
  });

  it('does not edit a published product', async () => {
    db.product.findUnique.mockResolvedValue({ isPublished: true });

    const result = await updateProductDraft({ id: 'p-1', adminId: 'admin-1', product: draft });

    expect(result).toEqual({ success: false, error: 'Only unpublished drafts can be edited' });
    expect(db.product.update).not.toHaveBeenCalled();
  });

  it('does not replace stages once evaluations or orders reference the product', async () => {
    db.product.findUnique.mockResolvedValue({ isPublished: false });
    db.evaluation.findFirst.mockResolvedValue({ id: 'evaluation-1' });

    const result = await updateProductDraft({ id: 'p-1', adminId: 'admin-1', product: draft });

    expect(result).toEqual({ success: false, error: 'A product with evaluation or order history cannot be edited' });
    expect(db.product.update).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('does not edit a draft that already has an order', async () => {
    db.product.findUnique.mockResolvedValue({ isPublished: false });
    db.order.findFirst.mockResolvedValue({ id: 'order-1' });

    const result = await updateProductDraft({ id: 'p-1', adminId: 'admin-1', product: draft });

    expect(result).toEqual({ success: false, error: 'A product with evaluation or order history cannot be edited' });
    expect(db.product.update).not.toHaveBeenCalled();
    expect(db.auditLog.create).not.toHaveBeenCalled();
  });

  it('validates replacement terms before opening a database transaction', async () => {
    const result = await updateProductDraft({ id: 'p-1', adminId: 'admin-1', product: { ...draft, price: 0 } });

    expect(result).toEqual({ success: false, error: 'Enter an evaluation fee greater than zero' });
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});
