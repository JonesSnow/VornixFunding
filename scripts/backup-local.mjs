import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ensureLocalDatabase, findPostgresTool, localDatabaseUrl } from './local-postgres.mjs';

function run(tool, args, capture = false) {
  const result = spawnSync(tool, args, { encoding: 'utf8', windowsHide: true, stdio: capture ? 'pipe' : 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `${tool.split(/[\\/]/).at(-1)} exited with code ${result.status}`);
  return capture ? result.stdout.trim() : undefined;
}

try {
  ensureLocalDatabase();
  const url = new URL(localDatabaseUrl());
  if (url.hostname !== '127.0.0.1' || url.port !== '55432' || url.pathname !== '/vornix_dev') {
    throw new Error('Backup stopped because the configured target is not the local VORNIX development database.');
  }
  const backupDirectory = resolve('.local-vornix/backups');
  mkdirSync(backupDirectory, { recursive: true });
  const stamp = new Date().toISOString().replaceAll(':', '-').replaceAll('.', '-');
  const backupPath = join(backupDirectory, `vornix-dev-${stamp}.dump`);
  if (existsSync(backupPath)) throw new Error('A backup with this timestamp already exists; no file was overwritten.');
  url.search = '';
  try {
    run(findPostgresTool('pg_dump'), ['--no-password', '--format=custom', '--no-owner', '--no-acl', '--file', backupPath, '--dbname', url.toString()]);
    const archive = run(findPostgresTool('pg_restore'), ['--list', backupPath], true);
    if (!archive.includes('TABLE DATA')) throw new Error('The backup archive could not be verified.');
  } catch (error) {
    if (existsSync(backupPath)) rmSync(backupPath);
    throw error;
  }
  process.stdout.write(`Local PostgreSQL backup created and archive-checked: ${backupPath} (${statSync(backupPath).size} bytes).\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Could not back up the local VORNIX database.'}\n`);
  process.exitCode = 1;
}