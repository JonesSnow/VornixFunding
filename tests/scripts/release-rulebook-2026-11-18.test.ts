import { describe, expect, it } from 'vitest';
import { buildDesiredRulebookProducts } from '../../scripts/reconcile-rulebook-products.mjs';
import { planVersionedRulebookRelease } from '../../scripts/release-rulebook-2026-11-18.mjs';

const desired = buildDesiredRulebookProducts();
const activeOld = desired.map((product, index) => ({
  ...product,
  id: `old-${index}`,
  isPublished: true,
  publishedAt: new Date('2026-11-14T00:00:00Z'),
  archivedAt: null,
  terms: { ...product.terms, version: '2026-11-14' },
}));

describe('versioned rulebook release', () => {
  it('plans an atomic replacement of all 17 offers while preserving old rows', () => {
    const plan = planVersionedRulebookRelease(activeOld, desired);
    expect(plan).toMatchObject({ action: 'release', archiveIds: activeOld.map((product) => product.id) });
    expect(plan.create).toHaveLength(17);
    expect(plan.create.reduce((sum, product) => sum + product.stages.length, 0)).toBe(27);
  });

  it('treats an exact published replacement as a no-op', () => {
    const newActive = desired.map((product, index) => ({ ...product, id: `new-${index}`,
      isPublished: true, publishedAt: new Date('2026-11-18T00:00:00Z'), archivedAt: null }));
    expect(planVersionedRulebookRelease([...activeOld.map((product) => ({ ...product, archivedAt: new Date() })), ...newActive], desired).action)
      .toBe('already-released');
  });

  it('refuses partial, mixed or silently changed published catalogues', () => {
    expect(() => planVersionedRulebookRelease(activeOld.slice(1), desired)).toThrow(/active development catalogue/);
    expect(() => planVersionedRulebookRelease([...activeOld.slice(0, 16), { ...activeOld[16], terms: desired[16].terms }], desired))
      .toThrow(/Expected exactly one/);
    expect(() => planVersionedRulebookRelease(activeOld, desired.slice(1))).toThrow(/17-offer/);
  });
});
