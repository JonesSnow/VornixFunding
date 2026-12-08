export function isUniquePaymentCandidate(candidates: Array<{ id: string }>, paymentId: string): boolean {
  return candidates.length === 1 && candidates[0].id === paymentId;
}
