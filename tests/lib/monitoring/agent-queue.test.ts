import { describe, expect, it } from 'vitest';
import { monitoringQueueWhere, IDLE_STOCK_RECHECK_MS } from '@/lib/monitoring/agent-queue';

describe('local MT5 monitoring queue', () => {
  it('does not queue a suspended evaluation for trade monitoring', () => {
    const where = monitoringQueueWhere();
    const assigned = where.OR?.[1];
    expect(assigned).toMatchObject({
      status: 'ASSIGNED',
      evaluations: { some: { status: { in: ['PENDING', 'ACTIVE'] } } },
    });
    expect(JSON.stringify(assigned)).not.toContain('SUSPENDED');
  });

  it('rechecks idle stock after 48 hours', () => {
    expect(IDLE_STOCK_RECHECK_MS).toBe(48 * 60 * 60 * 1_000);
  });
});
