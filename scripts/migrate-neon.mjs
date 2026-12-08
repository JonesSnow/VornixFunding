import { createRequire } from 'node:module';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { createLocalRuntimeEnvironment, databaseEnvironmentForMigrations } from './local-runtime.mjs';
import { runPrismaMigrationWithRetry } from './migration-runner.mjs';

const operation = process.argv[2] ?? 'status';
if (!['status', 'deploy'].includes(operation)) {
  process.stderr.write('Use db:neon:status to inspect or db:neon:migrate to deploy migrations to the Neon development branch.\n');
  process.exit(2);
}

try {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  if (process.env.VORNIX_DATABASE_MODE?.trim().toLowerCase() !== 'neon') {
    throw new Error('Set VORNIX_DATABASE_MODE=neon before using Neon database commands.');
  }

  const env = createLocalRuntimeEnvironment({ sourceEnvironment: process.env });
  const require = createRequire(import.meta.url);
  const prismaCli = require.resolve('prisma/build/index.js');
  const result = await runPrismaMigrationWithRetry(process.execPath, [prismaCli, 'migrate', operation], {
    cwd: process.cwd(),
    env: databaseEnvironmentForMigrations(env),
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not prepare the Neon development database.'}\n`);
  process.exitCode = 1;
}
