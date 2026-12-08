import { describe, expect, it } from 'vitest';
import { getEffectiveMonitoringStatus, sequentialMonitoringCapacity } from '@/lib/monitoring/freshness';

describe('effective monitoring status', () => {
  const now = new Date('2026-11-13T12:00:00.000Z');

  it('keeps a healthy status while the last heartbeat is within the freshness window', () => {
    expect(getEffectiveMonitoringStatus('HEALTHY', new Date(now.getTime() - 90_000), now)).toBe('HEALTHY');
  });

  it('reports stale when a healthy account has stopped sending recent data', () => {
    expect(getEffectiveMonitoringStatus('HEALTHY', new Date(now.getTime() - 90_001), now)).toBe('STALE');
  });

  it('reports stale when a healthy record has no heartbeat', () => {
    expect(getEffectiveMonitoringStatus('HEALTHY', null, now)).toBe('STALE');
  });

  it('does not hide explicit error or startup states behind stale', () => {
    expect(getEffectiveMonitoringStatus('ERROR', new Date(now.getTime() - 60_000), now)).toBe('ERROR');
    expect(getEffectiveMonitoringStatus('STARTING', null, now)).toBe('STARTING');
  });

  it('does not treat a future heartbeat as proof of current health', () => {
    expect(getEffectiveMonitoringStatus('HEALTHY', new Date(now.getTime() + 1), now)).toBe('STALE');
  });
});

describe('sequential MT5 coverage', () => {
  it('shows that ten assigned accounts cannot all remain within a 90-second snapshot window', () => {
    expect(sequentialMonitoringCapacity(10, 15)).toEqual({
      queuedAccounts: 10, loginGapSeconds: 15, minimumRotationSeconds: 150,
      snapshotFreshnessSeconds: 90, exceedsFreshnessWindow: true,
    });
  });

  it('includes one-time stock verification in the same terminal queue', () => {
    expect(sequentialMonitoringCapacity(5, 15).exceedsFreshnessWindow).toBe(false);
    expect(sequentialMonitoringCapacity(6, 15).exceedsFreshnessWindow).toBe(true);
  });
});
