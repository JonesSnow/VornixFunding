import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureLocalDatabase, isLocalDatabaseRunning, stopLocalDatabase } from './local-postgres.mjs';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

try {
  // Start PostgreSQL before Playwright creates its WebServer process. If it is
  // started from that child on Windows, inherited console pipes can keep the
  // WebServer process open after its HTTP listener has stopped. Stop it again
  // only when this wrapper started it; preserve databases already in use.
  const databaseWasRunning = isLocalDatabaseRunning();
  ensureLocalDatabase();

  try {
    const playwrightCli = require.resolve('@playwright/test/cli');
    const result = spawnSync(process.execPath, [playwrightCli, 'test', ...process.argv.slice(2)], {
      cwd: projectRoot,
      env: { ...process.env, VORNIX_DATABASE_MODE: 'local' },
      stdio: 'inherit',
      windowsHide: true,
    });

    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    if (!databaseWasRunning) stopLocalDatabase();
  }
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not start the local Playwright checks.'}\n`);
  process.exitCode = 1;
}
