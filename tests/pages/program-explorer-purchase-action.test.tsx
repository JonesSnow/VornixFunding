import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ProgramExplorer } from '@/components/products/ProgramExplorer';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { ProductCategory } from '@/types';

describe('public purchase action availability', () => {
  it('shows the buy route and payment setup status when provider setup is incomplete', () => {
    const beginner = buildCatalogueFramework([]).find((program) => program.id === ProductCategory.BEGINNER);
    expect(beginner).toBeDefined();
    const programs = beginner ? [{
      ...beginner,
      accounts: beginner.accounts.map((account, index) => index === 0
        ? { ...account, isPublished: true, availableAccountCount: 1 }
        : account),
    }] : [];

    const html = renderToStaticMarkup(
      <ProgramExplorer
        catalogueAvailable
        checkoutConfigured={false}
        isAuthenticated={false}
        programs={programs}
      />,
    );

    expect(html).toContain('Sign in to buy this account');
    expect(html).toContain('Crypto payment setup is in progress');
    expect(html).toContain('/public/login?callbackUrl=%2Fcustomer%2Fcheckout');
  });
});
