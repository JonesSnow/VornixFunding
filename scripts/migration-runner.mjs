import { spawnSync } from 'node:child_process';

const TRANSIENT_DATABASE_FAILURE = /\bP1001\b|\bP1002\b|\bP1008\b|\bP1017\b|\bEAI_AGAIN\b|\bECONNRESET\b|\bETIMEDOUT\b|\bECONNREFUSED\b|\bENETUNREACH\b|temporary failure in name resolution|connection timed out/i;
const DEFAULT_RETRY_DELAYS_MS = [1_000, 2_000];

/**
 * Run a Prisma migration command, retrying only short-lived database connection failures.
 * Permanent schema and authentication errors are returned immediately.
 */
export async function runPrismaMigrationWithRetry(executable, args, {
  cwd = process.cwd(),
  env = process.env,
  spawnSyncImpl = spawnSync,
  sleepImpl = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
  stdout = process.stdout,
  stderr = process.stderr,
  maxAttempts = 3,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
} = {}) {
  const attempts = Number.isInteger(maxAttempts) ? Math.max(maxAttempts, 1) : 3;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    const result = spawnSyncImpl(executable, args, {
      cwd,
      env,
      encoding: 'utf8',
      stdio: 'pipe',
      windowsHide: true,
    });
    const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
    const isFinalAttempt = attempt === attempts;
    const shouldRetry = !result.error && result.status !== 0 && !isFinalAttempt && TRANSIENT_DATABASE_FAILURE.test(output);

    if (!shouldRetry) {
      if (result.stdout) stdout.write(result.stdout);
      if (result.stderr) stderr.write(result.stderr);
      return result;
    }

    const delay = retryDelaysMs[Math.min(attempt - 1, retryDelaysMs.length - 1)] ?? 0;
    stderr.write(`Database connection is temporarily unavailable; retrying the Prisma migration command (${attempt + 1}/${attempts}) in ${delay / 1_000} seconds.\n`);
    await sleepImpl(delay);
  }

  throw new Error('Prisma migration retry loop exited unexpectedly.');
}
