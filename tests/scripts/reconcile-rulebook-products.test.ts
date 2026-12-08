import { describe, expect, it } from 'vitest';
import { assertNeonDevelopmentTarget, planCatalogueReconciliation } from '../../scripts/reconcile-rulebook-products.mjs';
import { planRulebookPublication } from '../../scripts/publish-rulebook-catalogue.mjs';

const connection = (branch: string, database = 'vornix_dev') => ({
  VORNIX_DATABASE_MODE: 'neon',
  NEON_BRANCH: branch,
  DATABASE_URL_UNPOOLED: `postgresql://test:test@ep-vornix.ap-southeast-1.aws.neon.tech/${database}?sslmode=require`,
});
const developmentIdentity = {
  projectId: 'project-1',
  branchName: 'development',
  branchId: 'br-development',
  endpointId: 'ep-vornix',
  endpointBranchId: 'br-development',
};

const desiredProduct = {
  category: 'PRO',
  size: 'K25',
  name: 'Pro $25K',
  currency: 'USD',
  price: 39,
  profitTarget: 8,
  dailyDrawdown: 5,
  maxLoss: 10,
  rewardShare: 80,
  terms: { version: '2026-11-14' },
  stages: [
    { name: 'Stage 1', stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 3 },
    { name: 'Stage 2', stage: 'TWO', target: 5, dailyLoss: 5, overallLoss: 10, overallLossType: 'STATIC', tradingDays: 3 },
  ],
};

function currentProduct(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p-1',
    ...desiredProduct,
    isPublished: false,
    publishedAt: null,
    archivedAt: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    _count: { orders: 0, evaluations: 0 },
    stages: desiredProduct.stages.map((stage) => ({
      ...stage,
      maxLoss: stage.overallLoss,
    })),
    ...overrides,
  };
}

describe('safe rulebook product reconciliation', () => {
  it('allows only the development Neon branch and expected database', () => {
    expect(assertNeonDevelopmentTarget(connection('development'), developmentIdentity)).toEqual({
      branch: 'development', database: 'vornix_dev', projectId: 'project-1', branchId: 'br-development', endpointId: 'ep-vornix',
    });
    expect(() => assertNeonDevelopmentTarget(connection('production'), developmentIdentity)).toThrow(/development/);
    expect(() => assertNeonDevelopmentTarget(connection('development'), { ...developmentIdentity, endpointBranchId: 'br-production' })).toThrow(/verified as the linked development branch/);
    expect(() => assertNeonDevelopmentTarget(connection('development'), { ...developmentIdentity, endpointId: 'ep-other' })).toThrow(/verified as the linked development branch/);
    expect(() => assertNeonDevelopmentTarget({ ...connection('development'), DATABASE_URL_UNPOOLED: 'postgresql://localhost/vornix_dev' }, developmentIdentity)).toThrow(/Neon endpoint/);
  });

  it('keeps matching records unchanged and archives unmatched drafts without deleting them', () => {
    const obsolete = currentProduct({ id: 'old-1', category: 'PRO', size: 'K5', name: 'Old Pro 5K' });
    const plan = planCatalogueReconciliation([currentProduct(), obsolete], [desiredProduct]);

    expect(plan.summary).toEqual({ create: 0, update: 0, unchanged: 1, archive: 1 });
    expect(plan.assignments[0].existing?.id).toBe('p-1');
    expect(plan.archives.map((product) => product.id)).toEqual(['old-1']);
  });

  it('reuses a same-category legacy row for a missing size and is a no-op on the next run', () => {
    const oldSize = currentProduct({ id: 'legacy', category: 'PRO', size: 'K5', name: 'Legacy Pro 5K' });
    const firstPlan = planCatalogueReconciliation([oldSize], [desiredProduct]);
    expect(firstPlan.summary.update).toBe(1);
    expect(firstPlan.summary.create).toBe(0);

    const updated = currentProduct({ id: 'legacy' });
    const secondPlan = planCatalogueReconciliation([updated], [desiredProduct]);
    expect(secondPlan.summary).toEqual({ create: 0, update: 0, unchanged: 1, archive: 0 });
  });

  it('aborts before changes when order or evaluation history exists', () => {
    expect(() => planCatalogueReconciliation(
      [currentProduct({ _count: { orders: 1, evaluations: 0 } })],
      [desiredProduct],
    )).toThrow(/order or evaluation history/);
  });

  it('aborts instead of reconciling a published catalogue', () => {
    expect(() => planCatalogueReconciliation(
      [currentProduct({ isPublished: true })],
      [desiredProduct],
    )).toThrow(/already published/);
  });
});

describe('safe rulebook catalogue publication', () => {
  it('publishes only an exact, history-free set of finalized drafts', () => {
    expect(planRulebookPublication([currentProduct()], [desiredProduct])).toEqual({
      action: 'publish',
      productIds: ['p-1'],
    });
  });

  it('treats a complete published catalogue as an idempotent no-op', () => {
    expect(planRulebookPublication(
      [currentProduct({ isPublished: true, publishedAt: new Date('2026-11-14T12:00:00Z') })],
      [desiredProduct],
    )).toEqual({ action: 'already-published', productIds: ['p-1'] });
  });

  it('refuses partial publication and terms that differ from the finalized rulebook', () => {
    const secondDesired = { ...desiredProduct, size: 'K50' };
    expect(() => planRulebookPublication(
      [currentProduct({ isPublished: true, publishedAt: new Date() }), currentProduct({ id: 'p-2', size: 'K50' })],
      [desiredProduct, secondDesired],
    )).toThrow(/partial publication/);
    expect(() => planRulebookPublication(
      [currentProduct({ price: 45 })],
      [desiredProduct],
    )).toThrow(/exactly match the finalized rulebook/);
  });
});
