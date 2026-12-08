import { describe, expect, it } from 'vitest';
import { selectOpeningEquityBaseline } from '@/lib/evaluations/daily-opening-equity';

describe('new-rulebook UTC opening equity', () => {
  it('captures the first verified report inside the 00:00–00:30 UTC window', () => {
    const first = selectOpeningEquityBaseline({
      snapshotAt: new Date('2026-11-19T00:02:30Z'), snapshotEquity: 12_000,
      evaluationStartedAt: new Date('2026-11-18T15:00:00Z'), existing: null,
    });
    expect(first).toMatchObject({ openingEquity: 12_000, capturedNow: true });
    expect(selectOpeningEquityBaseline({
      snapshotAt: new Date('2026-11-19T00:10:00Z'), snapshotEquity: 11_900,
      evaluationStartedAt: new Date('2026-11-18T15:00:00Z'), existing: first,
    })).toMatchObject({ openingEquity: 12_000, capturedNow: false });
  });

  it('uses activation-day first report even when assignment starts after midnight', () => {
    expect(selectOpeningEquityBaseline({
      snapshotAt: new Date('2026-11-18T14:05:00Z'), snapshotEquity: 10_000,
      evaluationStartedAt: new Date('2026-11-18T14:00:00Z'), existing: null,
    }).openingEquity).toBe(10_000);
  });

  it('declines a late or missing midnight baseline instead of inventing one', () => {
    expect(selectOpeningEquityBaseline({
      snapshotAt: new Date('2026-11-19T00:30:01Z'), snapshotEquity: 9_000,
      evaluationStartedAt: new Date('2026-11-18T15:00:00Z'), existing: null,
    }).openingEquity).toBeNull();
  });
});
