export type OpeningEquityBaseline = {
  openingEquity: number | null;
  capturedAt: Date | null;
  capturedNow: boolean;
};

export function selectOpeningEquityBaseline(input: {
  snapshotAt: Date;
  snapshotEquity: number;
  evaluationStartedAt: Date;
  existing: { openingEquity: number | null; capturedAt?: Date | null } | null;
}): OpeningEquityBaseline {
  const { snapshotAt, snapshotEquity, evaluationStartedAt, existing } = input;
  if ([snapshotAt, evaluationStartedAt].some((date) => Number.isNaN(date.getTime())) || !Number.isFinite(snapshotEquity) || snapshotEquity <= 0) {
    throw new RangeError('Opening-equity capture requires a valid time and positive verified equity');
  }
  if (existing?.openingEquity !== null && existing?.openingEquity !== undefined) {
    return { openingEquity: existing.openingEquity, capturedAt: existing.capturedAt ?? null, capturedNow: false };
  }
  const dayStart = Date.UTC(snapshotAt.getUTCFullYear(), snapshotAt.getUTCMonth(), snapshotAt.getUTCDate());
  const activationDay = evaluationStartedAt.getTime() >= dayStart && evaluationStartedAt.getTime() <= snapshotAt.getTime();
  const insideUtcOpeningWindow = snapshotAt.getTime() >= dayStart && snapshotAt.getTime() <= dayStart + 30 * 60_000;
  if (!activationDay && !insideUtcOpeningWindow) return { openingEquity: null, capturedAt: null, capturedNow: false };
  return { openingEquity: snapshotEquity, capturedAt: snapshotAt, capturedNow: true };
}
