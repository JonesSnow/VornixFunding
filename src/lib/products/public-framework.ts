import { AccountSizeLabel, ProductCategory, type AccountSize, type Product } from '@/types';
import { getRulebookCatalogue } from '@/lib/products/rulebook';

export type CatalogueStage = {
  name: string;
  target: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: string;
  tradingDays: number;
};

export type CatalogueAccount = {
  id: string;
  size: string;
  inventorySize: AccountSize;
  fee: number;
  currency: string;
  availableAccountCount: number | null;
  profitTarget: number | null;
  dailyLoss: number;
  overallLoss: number;
  rewardShare: number;
  stages: CatalogueStage[];
  terms: Record<string, unknown> | null;
  isPublished: boolean;
};

export type CatalogueProgram = {
  id: ProductCategory;
  name: string;
  description: string;
  accounts: CatalogueAccount[];
};

const categoryNames: Record<ProductCategory, string> = {
  [ProductCategory.BEGINNER]: 'Beginner',
  [ProductCategory.PRO]: 'Pro',
  [ProductCategory.EXPERT]: 'Expert',
  [ProductCategory.DIRECT_FUNDED]: 'Direct-Funded',
};

const categoryDescriptions: Record<ProductCategory, string> = {
  [ProductCategory.BEGINNER]: 'Three evaluation stages with steady targets at each step.',
  [ProductCategory.PRO]: 'Two stages with a clear target at each checkpoint.',
  [ProductCategory.EXPERT]: 'One evaluation stage with a ten percent target.',
  [ProductCategory.DIRECT_FUNDED]: 'A direct programme without an evaluation stage or profit target.',
};

export function buildCatalogueFramework(products: Product[], stockCounts: Map<string, number> | null = null): CatalogueProgram[] {
  const activeProducts = new Map<string, Product>();
  for (const product of products) {
    if (product.archivedAt) continue;
    const key = `${product.category}:${product.size}`;
    const selected = activeProducts.get(key);
    // getProducts returns newest first; prefer a published offer over a newer draft.
    if (!selected || (!selected.isPublished && product.isPublished)) activeProducts.set(key, product);
  }
  const canonical = getRulebookCatalogue();

  return Object.values(ProductCategory).map((category) => {
    const categoryProducts = canonical.filter((product) => product.category === category);
    return {
      id: category,
      name: categoryNames[category],
      description: categoryDescriptions[category],
      accounts: categoryProducts.map((product) => {
        const stored = activeProducts.get(`${product.category}:${product.size}`);
        const published = stored?.isPublished ? stored : null;
        const stages = published?.stages.length ? published.stages : product.stages;
        return {
          id: stored?.id ?? `${product.category}-${product.size}`,
          size: AccountSizeLabel[product.size],
          inventorySize: product.size,
          fee: published?.price ?? product.price,
          currency: published?.currency ?? product.currency,
          availableAccountCount: stockCounts?.get(`${product.category}:${product.size}`) ?? (stockCounts ? 0 : null),
          profitTarget: published?.profitTarget ?? product.profitTarget,
          dailyLoss: published?.dailyDrawdown ?? product.dailyDrawdown,
          overallLoss: published?.maxLoss ?? product.maxLoss,
          rewardShare: published?.rewardShare ?? product.rewardShare,
          stages: stages.map((stage) => ({
            name: stage.name,
            target: stage.target,
            dailyLoss: stage.dailyLoss,
            overallLoss: stage.overallLoss,
            overallLossType: stage.overallLossType,
            tradingDays: stage.tradingDays,
          })),
          terms: published?.terms ?? product.terms,
          isPublished: stored?.isPublished === true,
        };
      }),
    };
  });
}
