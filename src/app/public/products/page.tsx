import type { Metadata } from 'next';
import { Container } from '@/components/layout/Container';
import { ProgramExplorer } from '@/components/products/ProgramExplorer';
import { getProducts } from '@/lib/products/management';
import { isMockModeEnabled } from '@/lib/prisma';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { authOptions } from '@/lib/auth';
import { getServerSession } from 'next-auth';
import { getDirectWalletAddress } from '@/lib/payments/wallet-chain';

export const metadata: Metadata = {
  title: 'Prop Firm Programmes and Account Sizes',
  description: 'Compare VORNIX Funding prop firm programmes by account size, entry fee, evaluation stages and trading rules.',
  alternates: { canonical: '/public/products' },
};

export const dynamic = 'force-dynamic';

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ productId?: string | string[] }> }) {
  const requestedProductId = (await searchParams).productId;
  const initialProductId = Array.isArray(requestedProductId) ? requestedProductId[0] : requestedProductId;
  const session = await getServerSession(authOptions);
  const isAuthenticated = Boolean(session?.user?.id);
  let products: Awaited<ReturnType<typeof getProducts>> = [];
  let catalogueAvailable = !isMockModeEnabled();
  if (catalogueAvailable) {
    try {
      products = await getProducts();
    } catch {
      catalogueAvailable = false;
    }
  }

  return (
    <div className="canvas-layer min-h-screen">
      <Container>
        <section className="py-8 sm:py-10">
        <div className="market-page-hero px-5 py-7 sm:px-8 sm:py-9">
          <div className="grid gap-5 lg:grid-cols-[1fr_auto] lg:items-end lg:gap-16">
            <div>
              <p className="market-page-kicker">01 / FIND YOUR PROGRAMME</p>
              <h1 className="max-w-[24ch] font-display text-4xl font-semibold leading-[0.98] tracking-[-0.04em] sm:text-5xl">
                Compare account sizes and rules.
              </h1>
              <p className="mt-4 max-w-2xl text-base leading-7 text-vornix-text-secondary">
                See the program fee, account size, stage targets, loss limits and trading conditions together — before you buy.
              </p>
            </div>
            <div className="market-page-fact text-sm leading-6 lg:max-w-64">
              <p className="font-semibold text-vornix-foreground">Four paths · 17 account choices</p>
              <p className="mt-1 text-vornix-text-secondary">A defined fee, target and risk schedule for every size.</p>
            </div>
          </div>
        </div>

        <ProgramExplorer catalogueAvailable={catalogueAvailable} checkoutConfigured={Boolean(getDirectWalletAddress())} isAuthenticated={isAuthenticated} initialProductId={initialProductId} programs={buildCatalogueFramework(products)} />
      </section>
      </Container>
    </div>
  );
}
