export type WalletMismatchAudit = {
  createdAt: Date | string;
  details: unknown;
};

export type WalletMismatchReview = {
  reason: 'POSSIBLE_AMOUNT_MISMATCH';
  transactionHash: string;
  transactionHashes: string[];
  observedAmount: string;
  expectedAmount: string;
  recordedAt: string;
  lastRecordedAt: string;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function normalizedDecimal(value: unknown): string | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!/^\d+(?:\.\d+)?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const trimmedFraction = fraction.replace(/0+$/, '');
  return trimmedFraction ? `${whole}.${trimmedFraction}` : whole;
}

export function buildWalletMismatchReview(
  audits: readonly WalletMismatchAudit[],
  expectedAmount: string,
): WalletMismatchReview | null {
  const expectedKey = normalizedDecimal(expectedAmount);
  if (!expectedKey) return null;

  const rows = audits.flatMap((audit) => {
    const details = record(audit.details);
    const hash = details?.transactionHash;
    const observedAmount = details?.observedAmount;
    const auditExpectedAmount = normalizedDecimal(details?.expectedAmount);
    const observedKey = normalizedDecimal(observedAmount);
    const createdAt = audit.createdAt instanceof Date ? audit.createdAt : new Date(audit.createdAt);
    if (auditExpectedAmount !== expectedKey || !observedKey || observedKey === expectedKey ||
        typeof hash !== 'string' || !/^0x[\da-f]{64}$/i.test(hash) || !Number.isFinite(createdAt.getTime())) return [];
    return [{ hash: hash.toLowerCase(), observedAmount: String(observedAmount), createdAt }];
  }).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  if (!rows.length) return null;
  const transactionHashes = [...new Set(rows.map((row) => row.hash))];
  return {
    reason: 'POSSIBLE_AMOUNT_MISMATCH',
    transactionHash: transactionHashes[0],
    transactionHashes,
    observedAmount: rows[0].observedAmount,
    expectedAmount,
    recordedAt: rows[0].createdAt.toISOString(),
    lastRecordedAt: rows[rows.length - 1].createdAt.toISOString(),
  };
}

export function mergeWalletReviewPayload(existing: unknown, review: WalletMismatchReview): Record<string, unknown> {
  const payload = { ...(record(existing) ?? {}) };
  const previousReview = record(payload.review);
  if (previousReview && previousReview.reason !== review.reason) {
    const previousHistory = Array.isArray(payload.reviewHistory) ? payload.reviewHistory : [];
    return { ...payload, reviewHistory: [...previousHistory, review] };
  }
  if (!previousReview) return { ...payload, review };

  const hashes = [
    ...(typeof previousReview.transactionHash === 'string' ? [previousReview.transactionHash] : []),
    ...(Array.isArray(previousReview.transactionHashes) ? previousReview.transactionHashes.filter((item): item is string => typeof item === 'string') : []),
    ...review.transactionHashes,
  ];
  return {
    ...payload,
    review: { ...previousReview, ...review, transactionHashes: [...new Set(hashes.map((hash) => hash.toLowerCase()))] },
  };
}
