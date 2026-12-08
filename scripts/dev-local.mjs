import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { assertLocalHostArguments, createLocalRuntimeEnvironment, databaseEnvironmentForMigrations, resolveLocalPort } from './local-runtime.mjs';
import { runPrismaMigrationWithRetry } from './migration-runner.mjs';

const require = createRequire(import.meta.url);

try {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  const requestedArgs = process.argv.slice(2);
  const env = createLocalRuntimeEnvironment({ port: resolveLocalPort(requestedArgs, process.env), development: true });
  const prismaCli = require.resolve('prisma/build/index.js');
  const nextCli = require.resolve('next/dist/bin/next');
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

  const nextArgs = assertLocalHostArguments(requestedArgs);
  const server = spawn(process.execPath, [nextCli, 'dev', ...nextArgs], {
    cwd: process.cwd(),
    env,
    stdio: 'inherit',
    windowsHide: true,
  });

  const stopServer = () => server.kill('SIGINT');
  process.once('SIGINT', stopServer);
  process.once('SIGTERM', stopServer);
  server.once('error', (error) => {
    process.stderr.write(`Could not start Next.js: ${error.message}\n`);
    process.exitCode = 1;
  });
  server.once('exit', (code, signal) => {
    process.exitCode = code ?? (signal ? 1 : 0);
  });
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not start the local VORNIX environment.'}\n`);
  process.exitCode = 1;
}
