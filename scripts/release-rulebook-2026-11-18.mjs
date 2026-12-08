import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { createLocalRuntimeEnvironment, databaseEnvironmentForMigrations } from './local-runtime.mjs';
import { ensureLocalDatabase, isLocalDatabaseRunning, stopLocalDatabase } from './local-postgres.mjs';
import { assertLocalDevelopmentDatabase } from './seed-local-catalogue.mjs';
import {
  assertNeonDevelopmentTarget,
  buildDesiredRulebookProducts,
  rulebook,
  verifyLinkedNeonEndpoint,
} from './reconcile-rulebook-products.mjs';

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function offerKey(product) {
  return `${product.category}:${product.size}`;
}

function matchesDesired(actual, desired) {
  const stages = [...actual.stages].sort((a, b) => a.stage.localeCompare(b.stage));
  const targetStages = [...desired.stages].sort((a, b) => a.stage.localeCompare(b.stage));
  return actual.name === desired.name
    && actual.currency === desired.currency
    && Number(actual.price) === desired.price
    && (actual.profitTarget === null ? null : Number(actual.profitTarget)) === desired.profitTarget
    && Number(actual.dailyDrawdown) === desired.dailyDrawdown
    && Number(actual.maxLoss) === desired.maxLoss
    && actual.rewardShare === desired.rewardShare
    && stableJson(actual.terms) === stableJson(desired.terms)
    && stages.length === targetStages.length
    && stages.every((stage, index) => stage.name === targetStages[index].name
      && stage.stage === targetStages[index].stage
      && Number(stage.target) === targetStages[index].target
      && Number(stage.dailyLoss) === targetStages[index].dailyLoss
      && Number(stage.overallLoss) === targetStages[index].overallLoss
      && stage.overallLossType === targetStages[index].overallLossType
      && stage.tradingDays === targetStages[index].tradingDays);
}

export function planVersionedRulebookRelease(existing, desired) {
  if (desired.length !== 17 || desired.reduce((sum, product) => sum + product.stages.length, 0) !== 27
    || new Set(desired.map(offerKey)).size !== 17
    || desired.some((product) => product.terms.version !== '2026-11-18')) {
    throw new Error('The approved 17-offer, 27-stage rulebook is incomplete or inconsistent.');
  }
  const active = existing.filter((product) => !product.archivedAt);
  if (active.length !== 17 || active.some((product) => !product.isPublished || !product.publishedAt)
    || new Set(active.map(offerKey)).size !== 17
    || desired.some((product) => !active.some((current) => offerKey(current) === offerKey(product)))) {
    throw new Error('The active development catalogue differs from the 17 approved offer keys; release stopped.');
  }
  const versions = new Set(active.map((product) => product.terms?.version));
  if (versions.size === 1 && versions.has('2026-11-18')) {
    if (desired.every((product) => matchesDesired(active.find((item) => offerKey(item) === offerKey(product)), product))) {
      return { action: 'already-released', archiveIds: [], create: [] };
    }
    throw new Error('The active 2026-11-18 catalogue does not match the approved rules; release stopped.');
  }
  if (versions.size !== 1 || !versions.has('2026-11-14')) {
    throw new Error('Expected exactly one 2026-11-14 catalogue version before the release.');
  }
  return { action: 'release', archiveIds: active.map((product) => product.id), create: desired };
}

function createProductData(product, publishedAt) {
  return {
    name: product.name,
    category: product.category,
    tier: product.category.toLowerCase().replace('_', '-'),
    size: product.size,
    currency: product.currency,
    price: product.price,
    profitTarget: product.profitTarget,
    dailyDrawdown: product.dailyDrawdown,
    maxLoss: product.maxLoss,
    rewardShare: product.rewardShare,
    isPublished: true,
    publishedAt,
    terms: product.terms,
    stages: { create: product.stages.map((stage) => ({
      name: stage.name,
      stage: stage.stage,
      target: stage.target,
      maxLoss: stage.overallLoss,
      dailyLoss: stage.dailyLoss,
      overallLoss: stage.overallLoss,
      overallLossType: stage.overallLossType,
      tradingDays: stage.tradingDays,
    })) },
  };
}

async function main() {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  const local = process.argv.includes('--local');
  const localWasRunning = local ? isLocalDatabaseRunning() : false;
  let target;
  let databaseUrl;
  if (local) {
    databaseUrl = ensureLocalDatabase();
    assertLocalDevelopmentDatabase('local', databaseUrl);
    target = { branch: 'local', database: 'vornix_dev' };
  } else {
    const runtime = createLocalRuntimeEnvironment({ sourceEnvironment: process.env });
    const identity = verifyLinkedNeonEndpoint(runtime);
    target = assertNeonDevelopmentTarget(databaseEnvironmentForMigrations(runtime), identity);
    databaseUrl = runtime.DATABASE_URL;
  }
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  const desired = buildDesiredRulebookProducts();
  try {
    const existing = await prisma.product.findMany({ include: { stages: true } });
    const plan = planVersionedRulebookRelease(existing, desired);
    const summary = { branch: target.branch, database: target.database, version: rulebook.version,
      action: plan.action, offers: desired.length, stages: desired.reduce((n, product) => n + product.stages.length, 0) };
    if (!process.argv.includes('--apply') || plan.action === 'already-released') {
      process.stdout.write(`${JSON.stringify({ mode: plan.action === 'already-released' ? 'no-op' : 'dry-run', ...summary })}\n`);
      return;
    }
    await prisma.$transaction(async (tx) => {
      // Block checkout and evaluation writes briefly while both public versions switch atomically.
      await tx.$executeRaw`LOCK TABLE "Product", "Order", "Evaluation" IN SHARE ROW EXCLUSIVE MODE`;
      const current = await tx.product.findMany({ include: { stages: true } });
      const freshPlan = planVersionedRulebookRelease(current, desired);
      if (freshPlan.action !== 'release' || stableJson(freshPlan.archiveIds.sort()) !== stableJson([...plan.archiveIds].sort())) {
        throw new Error('Catalogue changed since dry-run; no offer was replaced.');
      }
      const publishedAt = new Date();
      for (const id of freshPlan.archiveIds) {
        const updated = await tx.product.updateMany({
          where: { id, isPublished: true, archivedAt: null },
          data: { isPublished: false, archivedAt: publishedAt },
        });
        if (updated.count !== 1) throw new Error('A published offer changed during release.');
      }
      for (const product of freshPlan.create) {
        const created = await tx.product.create({ data: createProductData(product, publishedAt), select: { id: true } });
        await tx.auditLog.create({ data: {
          actorType: 'SYSTEM', action: 'RELEASE_APPROVED_RULEBOOK_OFFER',
          resource: 'Product', resourceId: created.id,
          details: { fromVersion: '2026-11-14', toVersion: rulebook.version,
            category: product.category, size: product.size,
            basis: 'Owner resolved all rulebook conflicts and requested publication; archived products retain prior purchases.' },
        } });
      }
    }, { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 60_000 });
    const verified = await prisma.product.findMany({ where: { archivedAt: null, isPublished: true }, include: { stages: true } });
    const result = planVersionedRulebookRelease(verified, desired);
    if (result.action !== 'already-released') throw new Error('Post-release catalogue verification failed.');
    process.stdout.write(`${JSON.stringify({ mode: 'applied-and-verified', ...summary, archivedOffers: plan.archiveIds.length })}\n`);
  } finally {
    await prisma.$disconnect();
    if (local && !localWasRunning) stopLocalDatabase();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Rulebook release failed.'}\n`);
    process.exitCode = 1;
  });
}
