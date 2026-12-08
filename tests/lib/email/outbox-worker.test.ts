import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ deliverPendingEmailOutbox: vi.fn() }));

import { shouldStartEmailOutboxWorker, startEmailOutboxWorker } from '@/lib/email/outbox-worker';

describe('email outbox worker', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.deliverPendingEmailOutbox.mockReset().mockResolvedValue({ sent: 1, pending: 0, skipped: 0 });
  });

  afterEach(() => {
    vi.clearAllTimers();
    Reflect.deleteProperty(globalThis, '__vornixEmailOutboxWorker');
    vi.useRealTimers();
  });

  it('processes due messages at startup and every 30 seconds, with only one worker per process', async () => {
    startEmailOutboxWorker(mocks.deliverPendingEmailOutbox);
    startEmailOutboxWorker(mocks.deliverPendingEmailOutbox);

    expect(mocks.deliverPendingEmailOutbox).toHaveBeenCalledTimes(1);
    expect(mocks.deliverPendingEmailOutbox).toHaveBeenCalledWith(50);

    await vi.advanceTimersByTimeAsync(30_000);

    expect(mocks.deliverPendingEmailOutbox).toHaveBeenCalledTimes(2);
  });

  it('runs with SMTP in local and Neon development, production, and stays off during builds or without SMTP', () => {
    const configuredLocal = { NODE_ENV: 'development', VORNIX_DATABASE_MODE: 'local', SMTP_USER: 'sender', SMTP_APP_PASSWORD: 'set' };
    expect(shouldStartEmailOutboxWorker(configuredLocal)).toBe(true);
    expect(shouldStartEmailOutboxWorker({ ...configuredLocal, VORNIX_DATABASE_MODE: 'neon' })).toBe(true);
    expect(shouldStartEmailOutboxWorker({ ...configuredLocal, NODE_ENV: 'production', VORNIX_DATABASE_MODE: 'neon' })).toBe(true);
    expect(shouldStartEmailOutboxWorker({ ...configuredLocal, NEXT_PHASE: 'phase-production-build' })).toBe(false);
    expect(shouldStartEmailOutboxWorker({ ...configuredLocal, SMTP_APP_PASSWORD: '' })).toBe(false);
    expect(shouldStartEmailOutboxWorker({ ...configuredLocal, NODE_ENV: 'test' })).toBe(false);
  });
});
