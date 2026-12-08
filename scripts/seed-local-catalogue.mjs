import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { ensureLocalDatabase, localDatabaseUrl } from './local-postgres.mjs';

const stageNames = ['ONE', 'TWO', 'THREE', 'FOUR'];
const accountLabels = {
  K1: '$1K', K5: '$5K', K10: '$10K', K25: '$25K', K50: '$50K',
  K60: '$60K', K100: '$100K', K250: '$250K', K500: '$500K', K1M: '$1M',
};

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function assertLocalDevelopmentDatabase(mode, connectionString) {
  if (mode !== 'local') throw new Error('Catalogue setup is available only in local mode.');
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error('Catalogue setup requires the fixed local VORNIX database.');
  }
  if (!['postgres:', 'postgresql:'].includes(url.protocol)
      || url.hostname !== '127.0.0.1'
      || url.port !== '55432'
      || url.pathname !== '/vornix_dev') {
    throw new Error('Catalogue setup requires the fixed local VORNIX database.');
  }
  return true;
}

export function buildDesiredCatalogue(rulebook) {
  const currency = rulebook.currency;
  return rulebook.programs.flatMap((program) => program.accounts.map((account) => {
    const stages = program.stageTargets.map((target, index) => ({
      name: `Stage ${index + 1}`,
      stage: stageNames[index],
      target,
      maxLoss: program.overallLoss,
      dailyLoss: program.dailyLoss,
      overallLoss: program.overallLoss,
      overallLossType: program.overallLossType,
      tradingDays: program.minimumTradingDaysPerStage ?? 0,
    }));
    const payout = program.payout;
    const terms = {
      version: rulebook.version,
      description: program.description,
      ...rulebook.commonTerms,
      overallLossType: program.overallLossType,
      overallLossRisesWithProfit: program.overallLossType === 'TRAILING',
      manualMartingaleAllowed: program.manualMartingaleAllowed,
      evaluationReset: program.evaluationResetEnabled
        ? rulebook.commonTerms.evaluationReset
        : { eligibleAfterFailure: false, automatic: false, exceptionalAdministrativeResetRequiresAudit: true },
      risk: program.risk,
      leverage: program.leverage,
      payout,
      evaluationResetEnabled: program.evaluationResetEnabled,
      maxRiskPerTradePercent: program.risk.maximumRiskPerTradePercent,
      maxCombinedOpenRiskPercent: program.risk.maximumCombinedOpenRiskPercent,
      minimumTradingDaysBeforePayout: payout?.minimumTradingDaysBeforeFirstPayout ?? null,
      firstPayoutAfterCalendarDays: payout?.firstPayoutAfterCalendarDays ?? null,
      bestDayConsistencyPercent: payout?.bestDayConsistencyLimitPercent ?? null,
      payoutIntervalCalendarDays: payout?.intervalCalendarDays ?? null,
      minimumPayoutAmount: payout?.minimumAmount ?? null,
      minimumTradingDaysPerStage: program.minimumTradingDaysPerStage,
    };

    return {
      name: `${program.name} ${accountLabels[account.size]}`,
      category: program.category,
      tier: program.category.toLowerCase().replace('_', '-'),
      size: account.size,
      currency,
      price: account.fee,
      profitTarget: stages[0]?.target ?? null,
      dailyDrawdown: program.dailyLoss,
      maxLoss: program.overallLoss,
      rewardShare: program.rewardShare,
      terms,
      isPublished: true,
      stages,
    };
  }));
}

function productMatches(product, desired) {
  if (product.name !== desired.name
      || product.category !== desired.category
      || product.tier !== desired.tier
      || product.size !== desired.size
      || product.currency !== desired.currency
      || Number(product.price) !== desired.price
      || (product.profitTarget === null ? null : Number(product.profitTarget)) !== desired.profitTarget
      || Number(product.dailyDrawdown) !== desired.dailyDrawdown
      || Number(product.maxLoss) !== desired.maxLoss
      || product.rewardShare !== desired.rewardShare
      || product.isPublished !== true
      || product.publishedAt == null
      || product.archivedAt != null
      || stableJson(product.terms) !== stableJson(desired.terms)) return false;
  const stages = [...(product.stages ?? [])].sort((left, right) => left.stage.localeCompare(right.stage));
  const expectedStages = [...desired.stages].sort((left, right) => left.stage.localeCompare(right.stage));
  return stages.length === expectedStages.length && stages.every((stage, index) => {
    const expected = expectedStages[index];
    return stage.name === expected.name
      && stage.stage === expected.stage
      && Number(stage.target) === expected.target
      && Number(stage.maxLoss) === expected.maxLoss
      && Number(stage.dailyLoss) === expected.dailyLoss
      && Number(stage.overallLoss) === expected.overallLoss
      && stage.overallLossType === expected.overallLossType
      && stage.tradingDays === expected.tradingDays;
  });
}

export function planLocalCatalogueSeed(existingProducts, desiredProducts) {
  if (existingProducts.length === 0) return { action: 'seed', products: desiredProducts };
  if (existingProducts.length === desiredProducts.length
      && desiredProducts.every((desired) => existingProducts.some((existing) => productMatches(existing, desired)))) {
    return { action: 'unchanged', products: [] };
  }
  throw new Error('Catalogue setup stopped safely: local product rows already exist and do not exactly match the finalized published catalogue.');
}

async function main() {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  ensureLocalDatabase();
  const databaseUrl = localDatabaseUrl();
  assertLocalDevelopmentDatabase('local', databaseUrl);
  const rulebookPath = resolve('src/lib/products/rulebook-catalogue-2026-11-18.json');
  const rulebook = JSON.parse(readFileSync(rulebookPath, 'utf8'));
  const desired = buildDesiredCatalogue(rulebook);
  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

  try {
    const existing = await prisma.product.findMany({ include: { stages: true } });
    const plan = planLocalCatalogueSeed(existing, desired);
    if (plan.action === 'unchanged') {
      process.stdout.write(`Local catalogue already matches rulebook ${rulebook.version}: ${desired.length} requestable programs, ${desired.reduce((sum, product) => sum + product.stages.length, 0)} stages.\n`);
      return;
    }

    const publishedAt = new Date();
    await prisma.$transaction(async (tx) => {
      for (const product of plan.products) {
        const { stages, ...productData } = product;
        const created = await tx.product.create({
          data: {
            ...productData,
            publishedAt,
            stages: { create: stages },
          },
          select: { id: true },
        });
        await tx.auditLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'SEED_LOCAL_DEMO_CATALOGUE',
            resource: 'Product',
            resourceId: created.id,
            details: { scope: 'LOCAL_DEVELOPMENT_ONLY', publicInternet: false, rulebookVersion: rulebook.version },
          },
        });
      }
    });
    process.stdout.write(`Published ${desired.length} finalized demo offers with ${desired.reduce((sum, product) => sum + product.stages.length, 0)} stages to the local-only catalogue. No payment was taken.\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Could not prepare the local VORNIX catalogue.'}\n`);
    process.exitCode = 1;
  });
}
