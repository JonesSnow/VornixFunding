import { describe, expect, it } from 'vitest';
import { calculateBestDayConsistency, getQualifyingTradeDays } from '@/lib/evaluations/trading-activity';

const deal = (ticket: string, positionTicket: string | null, entry: string, time: string, profit = 0) => ({
  ticket, positionTicket, entry, type: '0', symbol: 'EURUSD', occurredAt: new Date(time), profit, commission: 0, swap: 0,
});

describe('completed MT5 trading activity', () => {
  it('counts only a completed position held at least 60 seconds on its UTC close date', () => {
    const days = getQualifyingTradeDays([
      deal('1', 'p1', '0', '2026-11-18T23:58:00Z'),
      deal('2', 'p1', '1', '2026-11-18T23:59:00Z'),
      deal('3', 'p2', '0', '2026-11-18T23:59:30Z'),
      deal('4', 'p2', '1', '2026-11-19T00:00:29Z'),
      deal('5', 'p3', '0', '2026-11-19T00:00:00Z'),
      deal('6', 'p3', '1', '2026-11-19T00:01:00Z'),
      deal('7', null, '1', '2026-11-20T00:00:00Z'),
    ]);
    expect(days).toEqual(['2026-11-18', '2026-11-19']);
  });

  it('handles partial closes and excludes missing open evidence', () => {
    expect(getQualifyingTradeDays([
      deal('1', 'p1', '1', '2026-11-18T12:00:00Z'),
      deal('2', 'p2', '0', '2026-11-18T12:01:00Z'),
      deal('3', 'p2', '1', '2026-11-18T12:02:00Z'),
      deal('4', 'p2', '1', '2026-11-19T12:02:00Z'),
    ])).toEqual(['2026-11-18', '2026-11-19']);
  });
});

describe('best-day consistency', () => {
  it('calculates the largest profitable UTC day over total net trading profit', () => {
    const result = calculateBestDayConsistency([
      deal('1', 'a', '1', '2026-11-18T12:00:00Z', 100),
      deal('2', 'b', '1', '2026-11-19T12:00:00Z', 100),
      deal('3', 'c', '1', '2026-11-20T12:00:00Z', 100),
      deal('4', 'd', '1', '2026-11-21T12:00:00Z', 100),
    ]);
    expect(result).toMatchObject({ totalNetProfit: 400, bestDayProfit: 100, bestDayPercent: 25 });
  });

  it('returns no ratio when net profit is zero or negative', () => {
    expect(calculateBestDayConsistency([deal('1', 'a', '1', '2026-11-18T12:00:00Z', -10)]).bestDayPercent).toBeNull();
  });
});
