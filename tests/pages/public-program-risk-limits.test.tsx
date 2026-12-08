import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProgramExplorer } from '@/components/products/ProgramExplorer';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { ProductCategory } from '@/types';

describe('public program risk limits', () => {
  it.each([
    [ProductCategory.BEGINNER, '2', '4'],
    [ProductCategory.PRO, '2', '4'],
    [ProductCategory.EXPERT, '2', '4'],
    [ProductCategory.DIRECT_FUNDED, '1', '2'],
  ])('shows the rulebook risk caps for %s accounts', (category, perTrade, combined) => {
    const program = buildCatalogueFramework([]).find((item) => item.id === category);
    expect(program).toBeDefined();

    const html = renderToStaticMarkup(
      <ProgramExplorer
        catalogueAvailable
        checkoutConfigured={false}
        isAuthenticated={false}
        programs={program ? [program] : []}
      />,
    );

    expect(html).toContain('Risk per trade');
    expect(html).toContain(`Maximum ${perTrade}%`);
    expect(html).toContain('Combined open risk');
    expect(html).toContain(`Maximum ${combined}%`);
  });
});
