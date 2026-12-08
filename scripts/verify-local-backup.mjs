import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { ensureLocalDatabase, findPostgresTool } from './local-postgres.mjs';

const host = '127.0.0.1';
const port = '55432';
const username = 'postgres';
function run(tool, args, capture = false) {
  const result = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true, stdio: capture ? 'pipe' : 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `${tool.split(/[\\/]/).at(-1)} exited with code ${result.status}`);
  return capture ? result.stdout.trim() : undefined;
}

let temporaryDatabase;
let databaseCreated = false;
try {
  ensureLocalDatabase();
  const backupDirectory = resolve('.local-vornix/backups');
  const requestedPath = process.argv[2] ? resolve(process.argv[2]) : null;
  const latestBackup = !requestedPath && existsSync(backupDirectory)
    ? readdirSync(backupDirectory).filter((name) => name.endsWith('.dump')).sort().at(-1)
    : null;
  const backupPath = requestedPath ?? (latestBackup ? resolve(backupDirectory, latestBackup) : null);
  if (!backupPath || !existsSync(backupPath)) throw new Error('Provide a readable local PostgreSQL backup archive to verify.');
  if (basename(backupPath).includes('..')) throw new Error('The backup file name is invalid.');
  run(findPostgresTool('pg_restore'), ['--list', backupPath], true);

  temporaryDatabase = `vornix_restore_check_${Date.now()}_${randomBytes(3).toString('hex')}`;
  run(findPostgresTool('createdb'), ['--host', host, '--port', port, '--username', username, '--template', 'template0', temporaryDatabase]);
  databaseCreated = true;
  run(findPostgresTool('pg_restore'), ['--exit-on-error', '--no-owner', '--no-acl', '--host', host, '--port', port, '--username', username, '--dbname', temporaryDatabase, backupPath]);
  const tableCount = Number(run(findPostgresTool('psql'), [
    '--host', host, '--port', port, '--username', username, '--dbname', temporaryDatabase,
    '--no-psqlrc', '--tuples-only', '--no-align', '--command',
    "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'",
  ], true));
  const requiredTables = run(findPostgresTool('psql'), [
    '--host', host, '--port', port, '--username', username, '--dbname', temporaryDatabase,
    '--no-psqlrc', '--tuples-only', '--no-align', '--command',
    `SELECT (to_regclass('public."User"') IS NOT NULL AND to_regclass('public."Product"') IS NOT NULL AND to_regclass('public."MT5Account"') IS NOT NULL AND to_regclass('public."AccountSnapshot"') IS NOT NULL)`,
  ], true);
  if (tableCount < 1 || requiredTables !== 't') throw new Error('The restored archive is missing required VORNIX tables.');
  process.stdout.write(`Restore verification passed in isolated database ${temporaryDatabase}: ${tableCount} tables restored.\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not verify the local VORNIX backup.'}\n`);
  process.exitCode = 1;
} finally {
  if (databaseCreated) {
    try {
      run(findPostgresTool('dropdb'), ['--host', host, '--port', port, '--username', username, '--if-exists', temporaryDatabase]);
      process.stdout.write('Temporary restore database removed; the local development database was not modified.\n');
    } catch (error) {
      process.stderr.write(`Could not remove temporary verification database ${temporaryDatabase}; inspect and remove that exact local database after checking it.\n`);
      process.exitCode = 1;
    }
  }
}