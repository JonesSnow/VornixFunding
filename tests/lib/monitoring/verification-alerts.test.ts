import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  queueCustomerEmail: vi.fn(),
  queueCustomerNotification: vi.fn(),
}));

vi.mock('@/lib/email/outbox', () => ({ queueCustomerEmail: mocks.queueCustomerEmail }));
vi.mock('@/lib/notifications/queue', () => ({ queueCustomerNotification: mocks.queueCustomerNotification }));

import { queueAdminMt5VerificationAlert } from '@/lib/monitoring/verification-alerts';

describe('MT5 verification administrator alerts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.queueCustomerEmail.mockImplementation(async (_writer, input: { eventKey: string }) => `outbox-${input.eventKey}`);
    mocks.queueCustomerNotification.mockImplementation(async () => undefined);
  });

  it('queues an email and in-app alert for verified administrators only', async () => {
    const tx = {
      user: { findMany: vi.fn().mockResolvedValue([
        { id: 'admin-1', email: 'owner@example.test', name: 'Owner' },
        { id: 'admin-2', email: 'ops@example.test', name: null },
      ]) },
      emailOutbox: {},
      notification: {},
    };

    const ids = await queueAdminMt5VerificationAlert(tx as never, {
      eventKey: 'mt5-verification:account-id:event-1',
      login: '346266128',
      size: 'K10',
      category: 'BEGINNER',
      failure: 'BALANCE_MISMATCH',
    });

    expect(ids).toEqual([
      'outbox-mt5-verification:account-id:event-1:owner@example.test',
      'outbox-mt5-verification:account-id:event-1:ops@example.test',
    ]);
    expect(tx.user.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { role: { in: ['SUPER_ADMIN', 'ADMIN'] }, emailVerified: { not: null } },
      select: { id: true, email: true, name: true },
    }));
    expect(mocks.queueCustomerEmail).toHaveBeenCalledTimes(2);
    expect(mocks.queueCustomerNotification).toHaveBeenCalledTimes(2);
    const message = JSON.stringify(mocks.queueCustomerEmail.mock.calls);
    expect(message).toContain('$10K');
    expect(message).toContain('balance');
    expect(message).toContain('346266128');
    const notification = JSON.stringify(mocks.queueCustomerNotification.mock.calls);
    expect(notification).toContain('unavailable for assignment');
    expect(notification).not.toContain('evaluation failed');
  });

  it('tells operators an assigned evaluation remains in progress and will be retried', async () => {
    const tx = {
      user: { findMany: vi.fn().mockResolvedValue([{ id: 'admin-1', email: 'owner@example.test', name: 'Owner' }]) },
      emailOutbox: {}, notification: {},
    };
    await queueAdminMt5VerificationAlert(tx as never, {
      eventKey: 'mt5-verification:assigned:login-error', login: '12345678', size: 'K5', category: 'BEGINNER',
      failure: 'LOGIN_FAILED', assigned: true,
    });
    const message = JSON.stringify(mocks.queueCustomerEmail.mock.calls);
    expect(message).toContain('evaluation remains in progress');
    expect(message).toContain('stays in the retry queue');
    expect(JSON.stringify(mocks.queueCustomerNotification.mock.calls)).toContain('SYSTEM_ANNOUNCEMENT');
  });

  it('does not create notifications when no verified administrators exist', async () => {
    const tx = {
      user: { findMany: vi.fn().mockResolvedValue([]) },
      emailOutbox: {},
      notification: {},
    };

    const ids = await queueAdminMt5VerificationAlert(tx as never, {
      eventKey: 'mt5-verification:account-id:event-2',
      login: '346266128',
      size: 'K5',
      category: 'BEGINNER',
      failure: 'LOGIN_FAILED',
    });

    expect(ids).toEqual([]);
    expect(mocks.queueCustomerEmail).not.toHaveBeenCalled();
    expect(mocks.queueCustomerNotification).not.toHaveBeenCalled();
  });
});
