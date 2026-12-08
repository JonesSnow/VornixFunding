import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { assertLocalHostArguments, createLocalRuntimeEnvironment, databaseEnvironmentForMigrations, resolveLocalPort } from './local-runtime.mjs';
import { runPrismaMigrationWithRetry } from './migration-runner.mjs';

const require = createRequire(import.meta.url);
const operation = process.argv[2];

if (!['build', 'start'].includes(operation)) {
  process.stderr.write('Use this local runner for the build or production start command.\n');
  process.exit(2);
}

try {
  setNextEnvironmentMode('production');
  loadEnvConfig(process.cwd());
  const extraArguments = process.argv.slice(3);
  const port = resolveLocalPort(extraArguments, process.env);
  const env = createLocalRuntimeEnvironment({ port });
  if (operation === 'start') {
    const prismaCli = require.resolve('prisma/build/index.js');
    const migrationAction = env.VORNIX_DATABASE_MODE === 'neon' ? 'status' : 'deploy';
    const migration = await runPrismaMigrationWithRetry(process.execPath, [prismaCli, 'migrate', migrationAction], {
      cwd: process.cwd(),
      env: databaseEnvironmentForMigrations(env),
    });
    if (migration.error) throw migration.error;
    if (migration.status !== 0) {
      if (env.VORNIX_DATABASE_MODE === 'neon') {
        process.stderr.write('Neon development database is not ready. Review the status output, then run `pnpm.cmd db:neon:migrate` to apply migrations.\n');
      }
      process.exit(migration.status ?? 1);
    }
  }

  const nextCli = require.resolve('next/dist/bin/next');
  const nextArguments = operation === 'start'
    ? assertLocalHostArguments(extraArguments)
    : extraArguments;
  const server = spawn(process.execPath, [nextCli, operation, ...nextArguments], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
    windowsHide: true,
  });

  const stopServer = () => server.kill('SIGINT');
  process.once('SIGINT', stopServer);
  process.once('SIGTERM', stopServer);
  server.once('error', (error) => {
    process.stderr.write(`Could not run the local Next.js ${operation}: ${error.message}\n`);
    process.exitCode = 1;
  });
  server.once('exit', (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0);
  });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not prepare the local VORNIX runtime.'}\n`);
  process.exitCode = 1;
}
