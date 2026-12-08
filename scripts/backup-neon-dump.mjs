import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { findPostgresTool } from './local-postgres.mjs';
import { neonDevelopmentDatabaseUrls } from './local-runtime.mjs';

try {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  if (process.env.VORNIX_DATABASE_MODE?.trim().toLowerCase() !== 'neon') {
    throw new Error('The configured VORNIX database is not Neon development.');
  }

  const { directUrl } = neonDevelopmentDatabaseUrls(process.env);
  const database = new URL(directUrl);
  const backupDirectory = resolve('.local-vornix/backups');
  const portableBin = resolve('.local-vornix/tools/postgresql18/pgsql/bin');
  const backupTool = (name) => {
    const executable = process.platform === 'win32' ? `${name}.exe` : name;
    const portableTool = join(portableBin, executable);
    return existsSync(portableTool) ? portableTool : findPostgresTool(name);
  };
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  const backupPath = join(backupDirectory, `neon-development-${stamp}.dump`);
  if (existsSync(backupPath)) throw new Error('A backup already exists with this timestamp.');

  const connectionEnvironment = {
    ...process.env,
    PGPASSWORD: decodeURIComponent(database.password),
    PGSSLMODE: database.searchParams.get('sslmode') || 'require',
    PGCONNECT_TIMEOUT: '30',
  };
  const dump = spawnSync(backupTool('pg_dump'), [
    '--no-password', '--format=custom', '--no-owner', '--no-acl',
    '--host', database.hostname, '--port', database.port || '5432',
    '--username', decodeURIComponent(database.username),
    '--dbname', decodeURIComponent(database.pathname.slice(1)),
    '--file', backupPath,
  ], { cwd: process.cwd(), env: connectionEnvironment, windowsHide: true, encoding: 'utf8', timeout: 10 * 60 * 1000 });

  if (dump.error || dump.status !== 0) {
    if (existsSync(backupPath)) rmSync(backupPath);
    const reason = dump.error ? dump.error.code || 'PROCESS_ERROR'
      : /password authentication failed/i.test(dump.stderr) ? 'AUTH_FAILED'
      : /could not (translate host name|resolve)/i.test(dump.stderr) ? 'DNS_FAILED'
      : /connection (timed out|refused)/i.test(dump.stderr) ? 'CONNECTION_FAILED'
      : /server version mismatch/i.test(dump.stderr) ? 'VERSION_MISMATCH'
      : `PG_DUMP_EXIT_${dump.status}`;
    throw new Error(`Neon development backup failed (${reason}); no complete archive was kept.`);
  }

  const archive = spawnSync(backupTool('pg_restore'), ['--list', backupPath], {
    cwd: process.cwd(), windowsHide: true, encoding: 'utf8',
  });
  if (archive.error || archive.status !== 0 || !archive.stdout.includes('TABLE DATA') || statSync(backupPath).size === 0) {
    rmSync(backupPath);
    throw new Error('Neon development backup failed archive verification.');
  }

  process.stdout.write(`Neon development archive verified: ${backupPath} (${statSync(backupPath).size} bytes).\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Neon development backup failed.'}\n`);
  process.exitCode = 1;
}
