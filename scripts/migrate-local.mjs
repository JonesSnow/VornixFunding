import { createRequire } from 'node:module';
import { ensureLocalDatabase } from './local-postgres.mjs';
import { runPrismaMigrationWithRetry } from './migration-runner.mjs';

const operation = process.argv[2] ?? 'deploy';
if (!['deploy', 'status'].includes(operation)) {
  process.stderr.write('Use db:local:migrate to deploy or db:local:status to inspect local migrations.\n');
  process.exit(2);
}

try {
  const DATABASE_URL = ensureLocalDatabase();
  const require = createRequire(import.meta.url);
  const prismaCli = require.resolve('prisma/build/index.js');
  const result = await runPrismaMigrationWithRetry(process.execPath, [prismaCli, 'migrate', operation], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL, DATABASE_URL_UNPOOLED: DATABASE_URL, VORNIX_DATABASE_MODE: 'local' },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not migrate the local database.'}\n`);
  process.exitCode = 1;
}
