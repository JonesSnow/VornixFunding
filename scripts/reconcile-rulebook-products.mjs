import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';
import { PrismaClient } from '@prisma/client';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { databaseEnvironmentForMigrations as selectMigrationEnvironment } from './local-runtime.mjs';

const rulebookPath = resolve(process.cwd(), 'src/lib/products/rulebook-catalogue-2026-11-18.json');
export const rulebook = JSON.parse(readFileSync(rulebookPath, 'utf8'));

export function assertNeonDevelopmentTarget(environment, identity) {
  if (environment.VORNIX_DATABASE_MODE?.trim().toLowerCase() !== 'neon') {
    throw new Error('Rulebook reconciliation only runs against the configured Neon development branch.');
  }
  if (environment.NEON_BRANCH?.trim().toLowerCase() !== 'development') {
    throw new Error('Rulebook reconciliation requires NEON_BRANCH=development.');
  }

  let url;
  try {
    url = new URL(environment.DATABASE_URL_UNPOOLED ?? environment.DATABASE_URL ?? '');
  } catch {
    throw new Error('The configured Neon development database URL is missing or invalid.');
  }
  if (!url.hostname.toLowerCase().endsWith('.neon.tech')) {
    throw new Error('The configured database is not a Neon endpoint.');
  }
  if (!identity
    || identity.branchName !== 'development'
    || identity.branchId !== identity.endpointBranchId
    || identity.endpointId !== url.hostname.toLowerCase().replace(/-pooler(?=\.)/, '').split('.')[0]) {
    throw new Error('The configured Neon endpoint could not be verified as the linked development branch.');
  }
  return {
    branch: 'development',
    database: decodeURIComponent(url.pathname.slice(1)),
    projectId: identity.projectId,
    branchId: identity.branchId,
    endpointId: identity.endpointId,
  };
}

function readLinkedProject() {
  let linked;
  try {
    linked = JSON.parse(readFileSync(resolve(process.cwd(), '.neon'), 'utf8'));
  } catch {
    throw new Error('The linked Neon project context is missing or invalid.');
  }
  if (typeof linked.projectId !== 'string' || !/^[a-z0-9-]+$/i.test(linked.projectId) || linked.branch !== 'development') {
    throw new Error('The linked Neon context must select the development branch.');
  }
  return linked;
}

function neonJson(args) {
  const executable = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'neon';
  const commandArgs = process.platform === 'win32' ? ['/d', '/s', '/c', 'neon.cmd', ...args] : args;
  const result = spawnSync(executable, commandArgs, { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) {
    throw new Error('Neon CLI could not verify the linked branch and endpoint. Check that the CLI is signed in.');
  }
  try {
    return JSON.parse(result.stdout);
  } catch {
    throw new Error('Neon CLI returned an unreadable branch identity.');
  }
}

export function verifyLinkedNeonEndpoint(environment) {
  const linked = readLinkedProject();
  const branches = neonJson(['branches', 'list', '--project-id', linked.projectId, '--output', 'json']);
  const branch = branches.find((item) => item.name === 'development');
  if (!branch) throw new Error('The linked Neon project does not have a development branch.');

  const endpointData = neonJson(['api', `/projects/${linked.projectId}/endpoints`]);
  const endpointId = new URL(environment.DATABASE_URL_UNPOOLED ?? environment.DATABASE_URL ?? '').hostname
    .toLowerCase().replace(/-pooler(?=\.)/, '').split('.')[0];
  const endpoint = endpointData.endpoints?.find((item) => item.id === endpointId);
  if (!endpoint) throw new Error('The configured database endpoint is not present in the linked Neon project.');
  return {
    projectId: linked.projectId,
    branchName: branch.name,
    branchId: branch.id,
    endpointId: endpoint.id,
    endpointBranchId: endpoint.branch_id,
  };
}

function numberOf(value) {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function stableJson(value) {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function hasHistory(product) {
  return (product._count?.orders ?? 0) > 0 || (product._count?.evaluations ?? 0) > 0;
}

function stagesMatch(product, desired) {
  if (!product) return false;
  const stageRows = [...(product.stages ?? [])].sort((left, right) => left.stage.localeCompare(right.stage));
  const desiredStages = [...desired.stages].sort((left, right) => left.stage.localeCompare(right.stage));
  return stageRows.length === desiredStages.length
    && stageRows.every((stage, index) => {
      const expected = desiredStages[index];
      return stage.name === expected.name
        && stage.stage === expected.stage
        && numberOf(stage.target) === expected.target
        && numberOf(stage.dailyLoss) === expected.dailyLoss
        && numberOf(stage.overallLoss) === expected.overallLoss
        && stage.overallLossType === expected.overallLossType
        && stage.tradingDays === expected.tradingDays;
    });
}

function productMatches(product, desired) {
  if (!product) return false;
  return product.category === desired.category
    && product.size === desired.size
    && product.name === desired.name
    && product.currency === desired.currency
    && numberOf(product.price) === desired.price
    && numberOf(product.profitTarget) === desired.profitTarget
    && numberOf(product.dailyDrawdown) === desired.dailyDrawdown
    && numberOf(product.maxLoss) === desired.maxLoss
    && product.rewardShare === desired.rewardShare
    && product.isPublished === false
    && product.publishedAt === null
    && product.archivedAt === null
    && stableJson(product.terms) === stableJson(desired.terms)
    && stagesMatch(product, desired);
}

export function planCatalogueReconciliation(existingProducts, desiredProducts) {
  if (existingProducts.some(hasHistory)) {
    throw new Error('Reconciliation stopped: a catalogue product has order or evaluation history.');
  }
  if (existingProducts.some((product) => product.isPublished)) {
    throw new Error('Reconciliation stopped: a catalogue product is already published.');
  }
  const keys = new Set();
  for (const product of desiredProducts) {
    const key = `${product.category}:${product.size}`;
    if (keys.has(key)) throw new Error(`Rulebook contains a duplicate product key: ${key}`);
    keys.add(key);
  }

  const unused = new Set(existingProducts.map((product) => product.id));
  const assignments = [];
  for (const desired of desiredProducts) {
    const candidates = existingProducts.filter((product) => unused.has(product.id));
    const exactMatch = candidates
      .filter((product) => product.category === desired.category && product.size === desired.size)
      .sort((left, right) => Number(Boolean(left.archivedAt)) - Number(Boolean(right.archivedAt)))[0];
    const replacement = exactMatch ?? candidates
      .filter((product) => product.category === desired.category && !product.archivedAt)
      .sort((left, right) => new Date(left.createdAt ?? 0).getTime() - new Date(right.createdAt ?? 0).getTime())[0];

    if (replacement) unused.delete(replacement.id);
    assignments.push({
      desired,
      existing: replacement ?? null,
      action: replacement ? (productMatches(replacement, desired) ? 'unchanged' : 'update') : 'create',
    });
  }

  const archives = existingProducts.filter((product) => unused.has(product.id) && !product.archivedAt);
  return {
    assignments,
    archives,
    summary: {
      create: assignments.filter((item) => item.action === 'create').length,
      update: assignments.filter((item) => item.action === 'update').length,
      unchanged: assignments.filter((item) => item.action === 'unchanged').length,
      archive: archives.length,
    },
  };
}

function productData(product) {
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
    terms: product.terms,
    isPublished: false,
    publishedAt: null,
    archivedAt: null,
    stages: {
      create: product.stages.map((stage) => ({
        name: stage.name,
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

export function buildDesiredRulebookProducts() {
  return rulebook.programs.flatMap((program) => program.accounts.map((account) => {
    const stages = program.stageTargets.map((target, index) => ({
      name: `Stage ${index + 1}`,
      stage: ['ONE', 'TWO', 'THREE', 'FOUR'][index],
      target,
      dailyLoss: program.dailyLoss,
      overallLoss: program.overallLoss,
      overallLossType: program.overallLossType,
      tradingDays: program.minimumTradingDaysPerStage ?? 0,
    }));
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
      payout: program.payout,
      evaluationResetEnabled: program.evaluationResetEnabled,
      maxRiskPerTradePercent: program.risk.maximumRiskPerTradePercent,
      maxCombinedOpenRiskPercent: program.risk.maximumCombinedOpenRiskPercent,
      minimumTradingDaysBeforePayout: program.payout?.minimumTradingDaysBeforeFirstPayout ?? null,
      firstPayoutAfterCalendarDays: program.payout?.firstPayoutAfterCalendarDays ?? null,
      bestDayConsistencyPercent: program.payout?.bestDayConsistencyLimitPercent ?? null,
      payoutIntervalCalendarDays: program.payout?.intervalCalendarDays ?? null,
      minimumPayoutAmount: program.payout?.minimumAmount ?? null,
      minimumTradingDaysPerStage: program.minimumTradingDaysPerStage,
    };
    return {
      category: program.category,
      name: `${program.name} ${({ K5: '$5K', K10: '$10K', K25: '$25K', K50: '$50K', K60: '$60K', K100: '$100K' })[account.size]}`,
      size: account.size,
      currency: rulebook.currency,
      price: account.fee,
      profitTarget: stages[0]?.target ?? null,
      dailyDrawdown: program.dailyLoss,
      maxLoss: program.overallLoss,
      rewardShare: program.rewardShare,
      terms,
      stages,
    };
  }));
}

async function main() {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  const identity = verifyLinkedNeonEndpoint(process.env);
  assertNeonDevelopmentTarget(process.env, identity);
  const databaseEnvironment = selectMigrationEnvironment(process.env);
  const target = assertNeonDevelopmentTarget(databaseEnvironment, identity);
  const prisma = new PrismaClient({ datasources: { db: { url: databaseEnvironment.DATABASE_URL } } });

  try {
    const existing = await prisma.product.findMany({
      include: {
        stages: true,
        _count: { select: { orders: true, evaluations: true } },
      },
    });
    const desired = buildDesiredRulebookProducts();

    const plan = planCatalogueReconciliation(existing, desired);
    const summary = { target, ...plan.summary, currentProducts: existing.length, desiredProducts: desired.length };
    if (!process.argv.includes('--apply')) {
      process.stdout.write(`${JSON.stringify({ mode: 'dry-run', ...summary })}\n`);
      return;
    }

    await prisma.$transaction(async (tx) => {
      const fresh = await tx.product.findMany({
        include: { stages: true, _count: { select: { orders: true, evaluations: true } } },
      });
      const freshPlan = planCatalogueReconciliation(fresh, desired);
      const now = new Date();
      for (const assignment of freshPlan.assignments) {
        if (assignment.action === 'unchanged') continue;
        const data = productData(assignment.desired);
        let productId = assignment.existing?.id;
        if (assignment.existing) {
          const old = assignment.existing;
          const { stages, ...productFields } = data;
          const updateData = stagesMatch(old, assignment.desired)
            ? productFields
            : { ...productFields, stages: { deleteMany: {}, create: stages.create } };
          const updated = await tx.product.update({
            where: { id: old.id },
            data: updateData,
            select: { id: true },
          });
          productId = updated.id;
        } else {
          const created = await tx.product.create({ data, select: { id: true } });
          productId = created.id;
        }
        await tx.auditLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'RECONCILE_RULEBOOK_PRODUCT',
            resource: 'Product',
            resourceId: productId,
            details: {
              version: rulebook.version,
              reason: 'Align development draft to the current VORNIX rulebook',
              oldName: assignment.existing?.name ?? null,
              oldCategory: assignment.existing?.category ?? null,
              oldSize: assignment.existing?.size ?? null,
              newName: assignment.desired.name,
              newCategory: assignment.desired.category,
              newSize: assignment.desired.size,
              oldTerms: assignment.existing?.terms ?? null,
              newTerms: assignment.desired.terms,
              oldStages: assignment.existing?.stages?.map((stage) => ({ stage: stage.stage, target: numberOf(stage.target) })) ?? [],
              newStages: assignment.desired.stages.map((stage) => ({ stage: stage.stage, target: stage.target })),
            },
          },
        });
      }

      for (const product of freshPlan.archives) {
        await tx.product.update({
          where: { id: product.id },
          data: { archivedAt: now, isPublished: false, publishedAt: null },
        });
        await tx.auditLog.create({
          data: {
            actorType: 'SYSTEM',
            action: 'ARCHIVE_OBSOLETE_RULEBOOK_PRODUCT',
            resource: 'Product',
            resourceId: product.id,
            details: { version: rulebook.version, name: product.name, category: product.category, size: product.size },
          },
        });
      }
    }, { isolationLevel: 'Serializable', maxWait: 10_000, timeout: 60_000 });

    const finalProducts = await prisma.product.findMany({
      where: { archivedAt: null },
      include: { stages: true },
    });
    const archivedCount = await prisma.product.count({ where: { archivedAt: { not: null } } });
    process.stdout.write(`${JSON.stringify({ mode: 'applied', ...summary, activeProducts: finalProducts.length, activeStages: finalProducts.reduce((sum, item) => sum + item.stages.length, 0), archivedProducts: archivedCount, publishedProducts: finalProducts.filter((item) => item.isPublished).length })}\n`);
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Rulebook reconciliation failed.'}\n`);
    process.exitCode = 1;
  });
}
