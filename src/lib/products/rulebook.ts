import catalogue from './rulebook-catalogue-2026-11-18.json';
import { AccountSizeLabel, EvaluationStage, OverallLossType, ProductCategory, type AccountSize } from '@/types';
import type { ProductStageInput } from '@/lib/products/management';

type RulebookProgram = (typeof catalogue.programs)[number];

export type RulebookProduct = {
  category: ProductCategory;
  name: string;
  description: string;
  size: AccountSize;
  currency: string;
  price: number;
  profitTarget: number | null;
  dailyDrawdown: number;
  maxLoss: number;
  rewardShare: number;
  stages: ProductStageInput[];
  terms: Record<string, unknown>;
};

const evaluationStages = [EvaluationStage.ONE, EvaluationStage.TWO, EvaluationStage.THREE, EvaluationStage.FOUR];

function toRulebookProduct(program: RulebookProgram, account: RulebookProgram['accounts'][number]): RulebookProduct {
  const stages = program.stageTargets.map((target, index) => ({
    name: `Stage ${index + 1}`,
    stage: evaluationStages[index],
    target,
    dailyLoss: program.dailyLoss,
    overallLoss: program.overallLoss,
    overallLossType: program.overallLossType as OverallLossType,
    tradingDays: program.minimumTradingDaysPerStage ?? 0,
  }));
  const payout = program.payout;
  const terms = {
    version: catalogue.version,
    description: program.description,
    ...catalogue.commonTerms,
    overallLossType: program.overallLossType,
    overallLossRisesWithProfit: program.overallLossType === 'TRAILING',
    manualMartingaleAllowed: program.manualMartingaleAllowed,
    evaluationReset: program.evaluationResetEnabled
      ? catalogue.commonTerms.evaluationReset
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
    category: program.category as ProductCategory,
    name: `${program.name} ${AccountSizeLabel[account.size as AccountSize]}`,
    description: program.description,
    size: account.size as AccountSize,
    currency: catalogue.currency,
    price: account.fee,
    profitTarget: stages[0]?.target ?? null,
    dailyDrawdown: program.dailyLoss,
    maxLoss: program.overallLoss,
    rewardShare: program.rewardShare,
    stages,
    terms,
  };
}

export function getRulebookCatalogue(): RulebookProduct[] {
  return catalogue.programs.flatMap((program) => program.accounts.map((account) => toRulebookProduct(program, account)));
}

export function getRulebookProduct(category: ProductCategory, size: AccountSize): RulebookProduct | null {
  const program = catalogue.programs.find((item) => item.category === category);
  const account = program?.accounts.find((item) => item.size === size);
  return program && account ? toRulebookProduct(program, account) : null;
}

export function getRulebookVersion(): string {
  return catalogue.version;
}
