const CLOSED_CUSTOMER_STATUSES = new Set(['FAILED', 'SUSPENDED', 'CANCELLED', 'PASSED', 'COMPLETED']);

export function isCustomerEvaluationClosed(status: string): boolean {
  return CLOSED_CUSTOMER_STATUSES.has(status);
}

export function customerEvaluationStatusLabel(status: string): string {
  return status === 'SUSPENDED' ? 'Paused' : status.toLowerCase().replaceAll('_', ' ');
}
