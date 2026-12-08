import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import {
  assertNeonDevelopmentTarget,
  buildDesiredRulebookProducts,
  planCatalogueReconciliation,
  rulebook,
  verifyLinkedNeonEndpoint,
} from './reconcile-rulebook-products.mjs';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { createLocalRuntimeEnvironment, databaseEnvironmentForMigrations } from './local-runtime.mjs';

export function planRulebookPublication(existingProducts, desiredProducts) {
  const currentlyPublished = existingProducts.filter((product) => !product.archivedAt && product.isPublished);
  if (currentlyPublished.length > 0 && currentlyPublished.length !== desiredProducts.length) {
    throw new Error('Refusing partial publication; review the catalogue in the administrator dashboard first.');
  }

  const draftView = existingProducts.map((product) => product.archivedAt
    ? product
    : { ...product, isPublished: false, publishedAt: null });
  const cataloguePlan = planCatalogueReconciliation(draftView, desiredProducts);
  if (cataloguePlan.summary.create !== 0
    || cataloguePlan.summary.update !== 0
    || cataloguePlan.summary.archive !== 0
    || cataloguePlan.summary.unchanged !== desiredProducts.length) {
    throw new Error('Refusing publication: every active product must exactly match the finalized rulebook.');
  }

  const productIds = cataloguePlan.assignments.map((assignment) => assignment.existing?.id).filter(Boolean);
  if (productIds.length !== desiredProducts.length) {
    throw new Error('Refusing publication: the finalized offer set is incomplete.');
  }

  const productById = new Map(existingProducts.map((product) => [product.id, product]));
  const publishedTargets = productIds.filter((id) => productById.get(id)?.isPublished);
  if (currentlyPublished.length !== publishedTargets.length) {
    throw new Error('Refusing publication: published offers do not match the finalized catalogue.');
  }
  if (publishedTargets.length === productIds.length) {
    if (publishedTargets.some((id) => !productById.get(id)?.publishedAt)) {
      throw new Error('Refusing publication: an offer is missing its publication timestamp.');
    }
    return { action: 'already-published', productIds };
  }

  return { action: 'publish', productIds };
}

async function main() {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  const runtimeEnvironment = createLocalRuntimeEnvironment({ sourceEnvironment: process.env });
  const identity = verifyLinkedNeonEndpoint(runtimeEnvironment);
  const migrationEnvironment = databaseEnvironmentForMigrations(runtimeEnvironment);
  const target = assertNeonDevelopmentTarget(migrationEnvironment, identity);
  if (target.branch !== 'development') throw new Error('Catalogue publication is restricted to Neon development.');

  // Publication is an application transaction, so use the pooled URL. The direct URL above is only used for branch identity checks.
  const prisma = new PrismaClient({ datasources: { db: { url: runtimeEnvironment.DATABASE_URL } } });
  try {
    const desired = buildDesiredRulebookProducts();
    const existing = await prisma.product.findMany({
      include: {
        stages: true,
        _count: { select: { orders: true, evaluations: true } },
      },
    });
    const plan = planRulebookPublication(existing, desired);
    const summary = {
      target: { branch: target.branch, database: target.database },
      rulebookVersion: rulebook.version,
      activeOffers: plan.productIds.length,
      action: plan.action,
    };

    if (plan.action === 'already-published') {
      process.stdout.write(`${JSON.stringify({ mode: 'no-op', ...summary })}\n`);
      return;
    }

    if (!process.argv.includes('--apply')) {
      process.stdout.write(`${JSON.stringify({ mode: 'dry-run', ...summary, requires: '--apply --approve-terms' })}\n`);
      return;
    }
    if (!process.argv.includes('--approve-terms')) {
      throw new Error('Publication requires --approve-terms; the finalized terms must be explicitly approved.');
    }

    await prisma.$transaction(async (tx) => {
      const fresh = await tx.product.findMany({
        include: {
          stages: true,
          _count: { select: { orders: true, evaluations: true } },
        },
      });
      const freshPlan = planRulebookPublication(fresh, desired);
      if (freshPlan.action !== 'publish'
        || freshPlan.productIds.length !== plan.productIds.length
        || freshPlan.productIds.some((id, index) => id !== plan.productIds[index])) {
        throw new Error('Catalogue changed after review; no offers were published.');
      }

      const publishedAt = new Date();
      for (const id of freshPlan.productIds) {
        const updated = await tx.product.updateMany({
          where: { id, isPublished: false, archivedAt: null },
          data: { isPublished: true, publishedAt },
        });
        if (updated.count !== 1) throw new Error('An offer changed during publication; transaction cancelled.');
        await tx.auditLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'PUBLISH_OWNER_APPROVED_RULEBOOK_PRODUCT',
            resource: 'Product',
            resourceId: id,
            details: {
              rulebookVersion: rulebook.version,
              termsApproved: true,
              approvalBasis: 'Owner confirmed all sizes and rules are finalized and requested publication.',
              targetBranch: 'development',
            },
          },
        });
      }
    }, { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 60_000 });

    const publishedProducts = await prisma.product.findMany({
      where: { isPublished: true, archivedAt: null },
      include: { stages: true },
      orderBy: [{ category: 'asc' }, { size: 'asc' }],
    });
    const publishedPlan = planRulebookPublication(publishedProducts.map((product) => ({
      ...product,
      _count: { orders: 0, evaluations: 0 },
    })), desired);
    if (publishedPlan.action !== 'already-published') {
      throw new Error('Post-publication verification failed: the public offer set does not match the rulebook.');
    }

    process.stdout.write(`${JSON.stringify({ mode: 'applied', ...summary, published: publishedProducts.length })}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Rulebook catalogue publication failed.'}\n`);
    process.exitCode = 1;
  });
}
