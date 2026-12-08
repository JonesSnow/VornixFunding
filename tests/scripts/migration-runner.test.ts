import { describe, expect, it, vi } from 'vitest';
import { runPrismaMigrationWithRetry } from '../../scripts/migration-runner.mjs';

describe('Prisma migration connection retry', () => {
  it('retries a transient Neon connection failure and returns the successful result', async () => {
    const run = vi.fn()
      .mockReturnValueOnce({ status: 1, error: null, stdout: '', stderr: 'Error: P1001: Cannot reach database server.' })
      .mockReturnValueOnce({ status: 0, error: null, stdout: 'Database schema is up to date.\n', stderr: '' });
    const sleep = vi.fn(async () => undefined);
    const stdout = { write: vi.fn() };
    const stderr = { write: vi.fn() };

    const result = await runPrismaMigrationWithRetry('node', ['prisma', 'migrate', 'status'], {
      cwd: 'D:/VORNIX',
      env: {},
      spawnSyncImpl: run,
      sleepImpl: sleep,
      stdout,
      stderr,
    });

    expect(run).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledOnce();
    expect(sleep).toHaveBeenCalledWith(1_000);
    expect(result.status).toBe(0);
    expect(stdout.write).toHaveBeenCalledWith('Database schema is up to date.\n');
    expect(stderr.write).toHaveBeenCalledWith(expect.stringContaining('retrying the Prisma migration command'));
  });

  it('does not retry permanent database errors such as invalid credentials', async () => {
    const run = vi.fn(() => ({ status: 1, error: null, stdout: '', stderr: 'Error: P1000: Authentication failed.' }));
    const sleep = vi.fn(async () => undefined);
    const stderr = { write: vi.fn() };

    const result = await runPrismaMigrationWithRetry('node', ['prisma', 'migrate', 'status'], {
      cwd: 'D:/VORNIX',
      env: {},
      spawnSyncImpl: run,
      sleepImpl: sleep,
      stdout: { write: vi.fn() },
      stderr,
    });

    expect(run).toHaveBeenCalledOnce();
    expect(sleep).not.toHaveBeenCalled();
    expect(result.status).toBe(1);
    expect(stderr.write).toHaveBeenCalledWith('Error: P1000: Authentication failed.');
  });

  it('stops after its bounded attempts when the database remains unreachable', async () => {
    const run = vi.fn(() => ({ status: 1, error: null, stdout: '', stderr: 'Error: P1001: Cannot reach database server.' }));
    const sleep = vi.fn(async () => undefined);
    const stderr = { write: vi.fn() };

    const result = await runPrismaMigrationWithRetry('node', ['prisma', 'migrate', 'status'], {
      cwd: 'D:/VORNIX',
      env: {},
      spawnSyncImpl: run,
      sleepImpl: sleep,
      stdout: { write: vi.fn() },
      stderr,
      maxAttempts: 3,
    });

    expect(run).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
    expect(result.status).toBe(1);
    expect(stderr.write).toHaveBeenCalledWith('Error: P1001: Cannot reach database server.');
  });
});
