import { describe, expect, it } from 'vitest';
import { isCustomerEvaluationClosed, customerEvaluationStatusLabel } from '@/lib/evaluations/customer-status';

describe('customer evaluation status presentation', () => {
  it.each(['FAILED', 'SUSPENDED', 'CANCELLED', 'PASSED', 'COMPLETED'])('%s is closed for the customer view', (status) => {
    expect(isCustomerEvaluationClosed(status)).toBe(true);
  });

  it('never calls a suspended evaluation failed', () => {
    expect(customerEvaluationStatusLabel('SUSPENDED')).toBe('Paused');
    expect(customerEvaluationStatusLabel('CANCELLED')).toBe('cancelled');
    expect(isCustomerEvaluationClosed('ACTIVE')).toBe(false);
  });
});
