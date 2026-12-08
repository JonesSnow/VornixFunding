import { getPrisma, isMockModeEnabled } from '@/lib/prisma';
import { Prisma } from '@prisma/client';
import { getRulebookCatalogue, getRulebookProduct } from '@/lib/products/rulebook';
import {
  AccountSize,
  EvaluationStage,
  OverallLossType,
  ProductCategory,
  type Product,
  type Stage,
  type UserTier,
} from '@/types';

const allowedSizes: Record<ProductCategory, AccountSize[]> = Object.fromEntries(
  Object.values(ProductCategory).map((category) => [
    category,
    getRulebookCatalogue().filter((product) => product.category === category).map((product) => product.size),
  ]),
) as Record<ProductCategory, AccountSize[]>;

const stageOrder = [EvaluationStage.ONE, EvaluationStage.TWO, EvaluationStage.THREE, EvaluationStage.FOUR];

export interface ProductStageInput {
  name: string;
  stage: EvaluationStage;
  target: number;
  dailyLoss: number;
  overallLoss: number;
  overallLossType: OverallLossType;
  tradingDays: number;
}

export interface CreateProductInput {
  name: string;
  category: ProductCategory;
  size: AccountSize;
  currency: string;
  price: number;
  profitTarget: number | null;
  dailyDrawdown: number;
  maxLoss: number;
  rewardShare: number;
  stages: ProductStageInput[];
}

export interface UpdateProductDraftInput {
  id: string;
  adminId: string;
  product: CreateProductInput;
}

export interface CreateRulesetInput extends ProductStageInput {
  productId: string;
}

function numberInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function validateCreateProductInput(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') return { valid: false, error: 'Product details are required' };
  const value = data as Partial<CreateProductInput>;

  if (typeof value.name !== 'string' || value.name.trim().length < 2 || value.name.trim().length > 100) {
    return { valid: false, error: 'Enter a product name between 2 and 100 characters' };
  }
  if (!Object.values(ProductCategory).includes(value.category as ProductCategory)) {
    return { valid: false, error: 'Choose a valid product category' };
  }
  if (!Object.values(AccountSize).includes(value.size as AccountSize)) {
    return { valid: false, error: 'Choose a valid account size' };
  }
  if (!allowedSizes[value.category as ProductCategory].includes(value.size as AccountSize)) {
    return { valid: false, error: 'That account size is not available for this category' };
  }
  if (typeof value.currency !== 'string' || !/^[A-Z]{3}$/.test(value.currency)) {
    return { valid: false, error: 'Enter a three-letter product currency such as USD' };
  }
  if (!numberInRange(value.price, 0.01, 100000)) return { valid: false, error: 'Enter an evaluation fee greater than zero' };
  if (!numberInRange(value.dailyDrawdown, 0.01, 100)) return { valid: false, error: 'Enter a daily loss limit between 0.01% and 100%' };
  if (!numberInRange(value.maxLoss, 0.01, 100)) return { valid: false, error: 'Enter an overall loss limit between 0.01% and 100%' };
  if (!numberInRange(value.rewardShare, 1, 100)) return { valid: false, error: 'Enter a reward share between 1% and 100%' };
  if (!Array.isArray(value.stages)) return { valid: false, error: 'Add the complete stage rules before saving this draft' };
  if (value.category === ProductCategory.DIRECT_FUNDED) {
    if (value.profitTarget !== null) return { valid: false, error: 'Direct-Funded programs do not have an evaluation target' };
    if (value.stages.length !== 0) return { valid: false, error: 'Direct-Funded programs do not have evaluation stages' };
    return { valid: true };
  }
  const stageCounts: Record<Exclude<ProductCategory, ProductCategory.DIRECT_FUNDED>, number[]> = {
    [ProductCategory.BEGINNER]: [3],
    [ProductCategory.PRO]: [2],
    [ProductCategory.EXPERT]: [1],
  };
  if (!numberInRange(value.profitTarget, 0.01, 100)) return { valid: false, error: 'Enter a profit target between 0.01% and 100%' };
  if (!stageCounts[value.category as Exclude<ProductCategory, ProductCategory.DIRECT_FUNDED>].includes(value.stages.length)) {
    return { valid: false, error: 'Choose the stage count defined for this product category' };
  }

  const seenStages = new Set<string>();
  for (const [index, stage] of value.stages.entries()) {
    if (!stage || !stageOrder.includes(stage.stage) || stage.stage !== stageOrder[index] || seenStages.has(stage.stage)) {
      return { valid: false, error: 'Stages must be unique and ordered from Stage 1' };
    }
    seenStages.add(stage.stage);
    if (typeof stage.name !== 'string' || !stage.name.trim() || stage.name.length > 60) {
      return { valid: false, error: `Enter a name for Stage ${index + 1}` };
    }
    if (!numberInRange(stage.target, 0.01, 100) || !numberInRange(stage.dailyLoss, 0.01, 100) || !numberInRange(stage.overallLoss, 0.01, 100)) {
      return { valid: false, error: `Enter valid percentage rules for Stage ${index + 1}` };
    }
    if (!Object.values(OverallLossType).includes(stage.overallLossType)) {
      return { valid: false, error: `Choose an overall loss method for Stage ${index + 1}` };
    }
    if (!Number.isInteger(stage.tradingDays) || stage.tradingDays < 1 || stage.tradingDays > 365) {
      return { valid: false, error: `Trading days for Stage ${index + 1} must be from 1 to 365` };
    }
  }

  return { valid: true };
}

export function validateCreateRulesetInput(data: unknown): { valid: boolean; error?: string } {
  if (!data || typeof data !== 'object') return { valid: false, error: 'Ruleset details are required' };
  const value = data as Partial<CreateRulesetInput>;
  if (typeof value.productId !== 'string' || value.productId.length < 1) return { valid: false, error: 'Choose a product' };
  if (typeof value.name !== 'string' || !value.name.trim()) return { valid: false, error: 'Enter a stage name' };
  if (!value.stage || !stageOrder.includes(value.stage)) return { valid: false, error: 'Choose a valid stage' };
  if (!numberInRange(value.target, 0.01, 100) || !numberInRange(value.dailyLoss, 0.01, 100) || !numberInRange(value.overallLoss, 0.01, 100)) {
    return { valid: false, error: 'Enter valid percentage rules' };
  }
  if (!value.overallLossType || !Object.values(OverallLossType).includes(value.overallLossType)) return { valid: false, error: 'Choose an overall loss method' };
  if (!Number.isInteger(value.tradingDays) || (value.tradingDays ?? 0) < 1 || (value.tradingDays ?? 0) > 365) {
    return { valid: false, error: 'Trading days must be from 1 to 365' };
  }
  return { valid: true };
}

export function mapCategoryToTier(category: ProductCategory): UserTier {
  switch (category) {
    case ProductCategory.BEGINNER: return 'beginner';
    case ProductCategory.PRO: return 'pro';
    case ProductCategory.EXPERT: return 'expert';
    case ProductCategory.DIRECT_FUNDED: return 'direct-funded';
  }
}

type ProductWithStages = Prisma.ProductGetPayload<{ include: { stages: true } }>;
type StageRecord = Prisma.StageGetPayload<object>;

export interface SetProductPublishedInput {
  id: string;
  published: boolean;
  adminId: string;
  termsApproved: boolean;
}

function serializeStage(stage: StageRecord): Stage {
  return {
    id: stage.id,
    name: stage.name,
    stage: stage.stage as EvaluationStage,
    target: Number(stage.target),
    profitTarget: Number(stage.target),
    maxLoss: Number(stage.maxLoss),
    dailyLoss: Number(stage.dailyLoss),
    overallLoss: Number(stage.overallLoss),
    overallLossType: stage.overallLossType,
    tradingDays: stage.tradingDays,
    createdAt: stage.createdAt,
    updatedAt: stage.updatedAt,
  };
}

function serializeProduct(product: ProductWithStages): Product {
  return {
    id: product.id,
    name: product.name,
    category: product.category as ProductCategory,
    tier: product.tier as UserTier,
    size: product.size as AccountSize,
    currency: product.currency || 'USD',
    price: Number(product.price),
    profitTarget: product.profitTarget === null ? null : Number(product.profitTarget),
    dailyDrawdown: Number(product.dailyDrawdown),
    maxLoss: Number(product.maxLoss),
    rewardShare: product.rewardShare,
    terms: product.terms && typeof product.terms === 'object' && !Array.isArray(product.terms)
      ? product.terms as Record<string, unknown>
      : null,
    isPublished: product.isPublished,
    publishedAt: product.publishedAt,
    archivedAt: product.archivedAt,
    stages: product.stages.map(serializeStage),
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) => left.localeCompare(right));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function matchesFinalizedRulebook(product: ProductWithStages): boolean {
  const canonical = getRulebookProduct(product.category as ProductCategory, product.size as AccountSize);
  if (!canonical || stableJson(product.terms) !== stableJson(canonical.terms)) return false;
  if (
    product.currency !== canonical.currency ||
    Number(product.price) !== canonical.price ||
    (product.profitTarget === null ? null : Number(product.profitTarget)) !== canonical.profitTarget ||
    Number(product.dailyDrawdown) !== canonical.dailyDrawdown ||
    Number(product.maxLoss) !== canonical.maxLoss ||
    product.rewardShare !== canonical.rewardShare ||
    product.stages.length !== canonical.stages.length
  ) return false;
  return product.stages.every((stage, index) => {
    const expected = canonical.stages[index];
    return expected
      && stage.stage === expected.stage
      && Number(stage.target) === expected.target
      && Number(stage.dailyLoss) === expected.dailyLoss
      && Number(stage.overallLoss) === expected.overallLoss
      && stage.overallLossType === expected.overallLossType
      && stage.tradingDays === expected.tradingDays;
  });
}

function productDraftData(input: CreateProductInput) {
  const canonical = getRulebookProduct(input.category, input.size);
  const canonicalTermsMatch = canonical
    && canonical.price === input.price
    && canonical.profitTarget === input.profitTarget
    && canonical.dailyDrawdown === input.dailyDrawdown
    && canonical.maxLoss === input.maxLoss
    && canonical.rewardShare === input.rewardShare
    && canonical.stages.length === input.stages.length
    && canonical.stages.every((stage, index) => {
      const supplied = input.stages[index];
      return supplied
        && stage.stage === supplied.stage
        && stage.target === supplied.target
        && stage.dailyLoss === supplied.dailyLoss
        && stage.overallLoss === supplied.overallLoss
        && stage.overallLossType === supplied.overallLossType
        && stage.tradingDays === supplied.tradingDays;
    });
  return {
    name: input.name.trim(),
    category: input.category,
    tier: mapCategoryToTier(input.category),
    size: input.size,
    currency: input.currency,
    price: input.price,
    profitTarget: input.profitTarget,
    dailyDrawdown: input.dailyDrawdown,
    maxLoss: input.maxLoss,
    rewardShare: input.rewardShare,
    terms: canonicalTermsMatch ? canonical.terms as Prisma.InputJsonValue : Prisma.DbNull,
    isPublished: false,
    publishedAt: null,
    archivedAt: null,
    stages: {
      create: input.stages.map((stage) => ({
        name: stage.name.trim(),
        stage: stage.stage,
        target: stage.target,
        maxLoss: stage.overallLoss,
        dailyLoss: stage.dailyLoss,
        overallLoss: stage.overallLoss,
        overallLossType: stage.overallLossType,
        tradingDays: stage.tradingDays,
      })),
    },
  };
}

export async function getProducts(options: { publishedOnly?: boolean; planningPreview?: boolean; includeArchived?: boolean; archivedOnly?: boolean } = {}): Promise<Product[]> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return [];

  const products = await prisma.product.findMany({
    where: {
      ...(options.archivedOnly ? { archivedAt: { not: null } } : options.includeArchived ? {} : { archivedAt: null }),
      ...(options.publishedOnly ? { isPublished: true } : {}),
      ...(options.planningPreview ? { isPublished: false } : {}),
    },
    include: { stages: { orderBy: { stage: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
  return products.map(serializeProduct);
}

export async function getProductById(id: string, options: { publishedOnly?: boolean; includeArchived?: boolean } = {}): Promise<Product | null> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return null;

  const product = await prisma.product.findUnique({
    where: { id },
    include: { stages: { orderBy: { stage: 'asc' } } },
  });
  if (!product || (options.publishedOnly && !product.isPublished) || (!options.includeArchived && product.archivedAt)) return null;
  return serializeProduct(product);
}

export async function createProduct(input: CreateProductInput): Promise<{ success: boolean; product?: Product; error?: string }> {
  const validation = validateCreateProductInput(input);
  if (!validation.valid) return { success: false, error: validation.error };

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { success: false, error: 'Product setup needs a connected database' };

  try {
    const product = await prisma.product.create({
      data: productDraftData(input),
      include: { stages: { orderBy: { stage: 'asc' } } },
    });
    return { success: true, product: serializeProduct(product) };
  } catch {
    console.error('Product draft creation failed');
    return { success: false, error: 'Could not save the product draft' };
  }
}

export async function updateProductDraft(input: UpdateProductDraftInput): Promise<{ success: boolean; product?: Product; error?: string }> {
  const validation = validateCreateProductInput(input.product);
  if (!validation.valid) return { success: false, error: validation.error };

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { success: false, error: 'Product setup needs a connected database' };
  if (!input.id.trim() || !input.adminId.trim()) return { success: false, error: 'Product and administrator are required' };
  const draftData = productDraftData(input.product);

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({ where: { id: input.id }, select: { isPublished: true, archivedAt: true } });
      if (!current) return { error: 'Product not found' as const };
      if (current.archivedAt) return { error: 'Archived products cannot be edited' as const };
      if (current.isPublished) return { error: 'Only unpublished drafts can be edited' as const };

      const [evaluation, order] = await Promise.all([
        tx.evaluation.findFirst({ where: { productId: input.id }, select: { id: true } }),
        tx.order.findFirst({ where: { productId: input.id }, select: { id: true } }),
      ]);
      if (evaluation || order) return { error: 'A product with evaluation or order history cannot be edited' as const };

      const product = await tx.product.update({
        where: { id: input.id },
        data: {
          ...draftData,
          stages: {
            deleteMany: {},
            create: draftData.stages.create,
          },
        },
        include: { stages: { orderBy: { stage: 'asc' } } },
      });
      await tx.auditLog.create({
        data: {
          userId: input.adminId,
          actorType: 'ADMIN',
          action: 'UPDATE_PRODUCT_DRAFT',
          resource: 'Product',
          resourceId: input.id,
          details: { stageCount: input.product.stages.length },
        },
      });
      return { product };
    }, { isolationLevel: 'Serializable' });

    if ('error' in result) return { success: false, error: result.error };
    return { success: true, product: serializeProduct(result.product) };
  } catch {
    console.error('Product draft update failed');
    return { success: false, error: 'Could not update the product draft' };
  }
}

export async function setProductPublished(input: SetProductPublishedInput): Promise<{ success: boolean; product?: Product; error?: string }> {
  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { success: false, error: 'Product publishing needs a connected database' };
  if (!input.id.trim() || !input.adminId.trim()) return { success: false, error: 'Product and administrator are required' };
  if (input.published && !input.termsApproved) {
    return { success: false, error: 'Confirm approved programme terms before publishing' };
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.product.findUnique({
        where: { id: input.id },
        include: { stages: { orderBy: { stage: 'asc' } } },
      });
      if (!current) return { error: 'Product not found' as const };
      if (current.archivedAt) return { error: 'Archived products cannot be published' as const };

      if (input.published) {
        const validation = validateCreateProductInput({
          name: current.name,
          category: current.category as ProductCategory,
          size: current.size as AccountSize,
          currency: current.currency,
          price: Number(current.price),
          profitTarget: current.profitTarget === null ? null : Number(current.profitTarget),
          dailyDrawdown: Number(current.dailyDrawdown),
          maxLoss: Number(current.maxLoss),
          rewardShare: current.rewardShare,
          stages: current.stages.map((stage) => ({
            name: stage.name,
            stage: stage.stage as EvaluationStage,
            target: Number(stage.target),
            dailyLoss: Number(stage.dailyLoss),
            overallLoss: Number(stage.overallLoss),
            overallLossType: stage.overallLossType,
            tradingDays: stage.tradingDays,
          })),
        });
        if (!validation.valid) return { error: validation.error ?? 'Complete every programme rule before publishing' };

        if (!matchesFinalizedRulebook(current)) {
          return { error: 'This product must match its finalized rulebook entry and include all customer terms before publication' as const };
        }

        const firstStage = current.stages[0];
        if (current.category !== ProductCategory.DIRECT_FUNDED && (!firstStage ||
          Number(current.profitTarget) !== Number(firstStage.target) ||
          Number(current.dailyDrawdown) !== Number(firstStage.dailyLoss) ||
          Number(current.maxLoss) !== Number(firstStage.overallLoss))) {
          return { error: 'Programme summary rules must match Stage 1 before publishing' };
        }
      }

      const product = await tx.product.update({
        where: { id: input.id },
        data: { isPublished: input.published, publishedAt: input.published ? new Date() : null },
        include: { stages: { orderBy: { stage: 'asc' } } },
      });
      await tx.auditLog.create({
        data: {
          userId: input.adminId,
          actorType: 'ADMIN',
          action: input.published ? 'PUBLISH_PRODUCT' : 'UNPUBLISH_PRODUCT',
          resource: 'Product',
          resourceId: input.id,
          details: { termsApproved: input.published && input.termsApproved },
        },
      });
      return { product };
    });
    if ('error' in result) return { success: false, error: result.error };
    return { success: true, product: serializeProduct(result.product) };
  } catch {
    console.error('Product publication update failed');
    return { success: false, error: 'Could not update product publication status' };
  }
}

export async function createRuleset(input: CreateRulesetInput): Promise<{ success: boolean; ruleset?: Stage; error?: string }> {
  const validation = validateCreateRulesetInput(input);
  if (!validation.valid) return { success: false, error: validation.error };

  const prisma = getPrisma();
  if (!prisma || isMockModeEnabled()) return { success: false, error: 'Ruleset setup needs a connected database' };

  try {
    const ruleset = await prisma.stage.create({
      data: {
        productId: input.productId,
        name: input.name.trim(),
        stage: input.stage,
        target: input.target,
        maxLoss: input.overallLoss,
        dailyLoss: input.dailyLoss,
        overallLoss: input.overallLoss,
        overallLossType: input.overallLossType,
        tradingDays: input.tradingDays,
      },
    });
    return { success: true, ruleset: serializeStage(ruleset) };
  } catch {
    console.error('Ruleset creation failed');
    return { success: false, error: 'Could not save the stage rules' };
  }
}

export async function getProductsWithCounts(): Promise<{ products: Product[]; total: number }> {
  const products = await getProducts();
  return { products, total: products.length };
}
