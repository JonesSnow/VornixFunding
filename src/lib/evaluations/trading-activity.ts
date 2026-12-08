import { isExecutedTradingDeal } from '@/lib/services/risk';

export type TradingActivityDeal = {
  ticket: string;
  positionTicket: string | null;
  entry: string;
  type: string;
  symbol: string;
  occurredAt: Date;
  profit: number;
  commission: number;
  swap: number;
};

function utcDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function getQualifyingTradeDays(deals: TradingActivityDeal[], minimumHoldSeconds = 60): string[] {
  if (!Number.isFinite(minimumHoldSeconds) || minimumHoldSeconds < 0) throw new RangeError('Minimum hold must be non-negative');
  const opened = new Map<string, Date>();
  const days = new Set<string>();
  for (const deal of [...deals].sort((a, b) => a.occurredAt.getTime() - b.occurredAt.getTime())) {
    if (!deal.positionTicket || !isExecutedTradingDeal(deal.type, deal.symbol) || Number.isNaN(deal.occurredAt.getTime())) continue;
    const entry = deal.entry.toUpperCase();
    if (entry === '0' || entry === 'IN') {
      if (!opened.has(deal.positionTicket)) opened.set(deal.positionTicket, deal.occurredAt);
      continue;
    }
    if (!['1', '2', '3', 'OUT', 'INOUT', 'OUT_BY'].includes(entry)) continue;
    const opening = opened.get(deal.positionTicket);
    if (opening && deal.occurredAt.getTime() - opening.getTime() >= minimumHoldSeconds * 1000) {
      days.add(utcDate(deal.occurredAt));
    }
    if (entry === '2' || entry === 'INOUT') opened.set(deal.positionTicket, deal.occurredAt);
  }
  return [...days].sort();
}

export function calculateBestDayConsistency(deals: TradingActivityDeal[]): {
  totalNetProfit: number;
  bestDayProfit: number;
  bestDayPercent: number | null;
} {
  const byDay = new Map<string, number>();
  for (const deal of deals) {
    if (!isExecutedTradingDeal(deal.type, deal.symbol)) continue;
    if (Number.isNaN(deal.occurredAt.getTime()) || ![deal.profit, deal.commission, deal.swap].every(Number.isFinite)) {
      throw new RangeError('Trading deal must contain valid MT5 time and amounts');
    }
    const day = utcDate(deal.occurredAt);
    byDay.set(day, (byDay.get(day) ?? 0) + deal.profit + deal.commission + deal.swap);
  }
  const totalNetProfit = [...byDay.values()].reduce((sum, amount) => sum + amount, 0);
  const bestDayProfit = Math.max(0, ...byDay.values());
  return { totalNetProfit, bestDayProfit, bestDayPercent: totalNetProfit > 0 ? bestDayProfit / totalNetProfit * 100 : null };
}
