import { describe, expect, it } from 'vitest';
import rulebook from '@/lib/products/rulebook-catalogue-2026-11-18.json';
import { assertLocalDevelopmentDatabase, buildDesiredCatalogue, planLocalCatalogueSeed } from '../../scripts/seed-local-catalogue.mjs';

describe('local demo catalogue setup', () => {
  const desired = buildDesiredCatalogue(rulebook);

  it('uses every finalized product, account size, term and stage as a published local offer', () => {
    expect(desired).toHaveLength(17);
    expect(desired.reduce((count, product) => count + product.stages.length, 0)).toBe(27);
    expect(desired.every((product) => product.isPublished)).toBe(true);
    expect(desired.find((product) => product.category === 'PRO' && product.size === 'K25')).toMatchObject({
      name: 'Pro $25K', price: 39, isPublished: true,
      stages: [
        { stage: 'ONE', target: 8, dailyLoss: 5, overallLoss: 10 },
        { stage: 'TWO', target: 5, dailyLoss: 5, overallLoss: 10 },
      ],
    });
  });

  it('seeds only an empty local development database and is idempotent for an exact seeded catalogue', () => {
    expect(planLocalCatalogueSeed([], desired).action).toBe('seed');
    const existing = desired.map((product, index) => ({
      ...product,
      id: `seeded-${index}`,
      archivedAt: null,
      publishedAt: new Date('2026-11-14T00:00:00Z'),
    }));
    expect(planLocalCatalogueSeed(existing, desired).action).toBe('unchanged');
    expect(() => planLocalCatalogueSeed(existing.slice(0, 1), desired)).toThrow(/stopped safely/);
  });

  it('refuses every target except the fixed local VORNIX development database', () => {
    expect(() => assertLocalDevelopmentDatabase('local', 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public')).not.toThrow();
    expect(() => assertLocalDevelopmentDatabase('neon', 'postgresql://user:secret@ep-test.neon.tech/vornix_dev?sslmode=require')).toThrow(/local mode/);
    expect(() => assertLocalDevelopmentDatabase('local', 'postgresql://user:secret@remote.example/vornix_dev')).toThrow(/local VORNIX database/);
  });
});
