import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const localRoot = join(projectRoot, '.local-vornix');
const dataDirectory = join(localRoot, 'postgres');
const logFile = join(localRoot, 'postgres.log');
const host = '127.0.0.1';
const port = '55432';
const appRole = 'vornix_app';
const database = 'vornix_dev';

export function findPostgresTool(name) {
  const executable = process.platform === 'win32' ? `${name}.exe` : name;
  const candidates = [
    process.env.VORNIX_POSTGRES_BIN && join(process.env.VORNIX_POSTGRES_BIN, executable),
    process.platform === 'win32' && join(process.env.LOCALAPPDATA ?? '', 'Programs', 'PostgreSQL', '17.11-5', 'pgsql', 'bin', executable),
    process.platform === 'win32' && join(process.env.ProgramFiles ?? '', 'PostgreSQL', '17', 'bin', executable),
  ].filter(Boolean);

  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }

  const command = process.platform === 'win32' ? 'where.exe' : 'which';
  const found = spawnSync(command, [executable], { encoding: 'utf8', windowsHide: true });
  const firstPath = found.status === 0 ? found.stdout.split(/\r?\n/).find(Boolean) : null;
  if (firstPath) return firstPath.trim();

  throw new Error(`PostgreSQL tool ${executable} was not found. Install PostgreSQL 15 or later, or set VORNIX_POSTGRES_BIN.`);
}

function run(tool, args, { capture = false } = {}) {
  const result = spawnSync(tool, args, {
    cwd: projectRoot,
    encoding: 'utf8',
    windowsHide: true,
    stdio: capture ? 'pipe' : 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const detail = capture ? result.stderr.trim() : '';
    throw new Error(detail || `${tool.split(/[\\/]/).at(-1)} exited with code ${result.status}`);
  }
  return capture ? result.stdout.trim() : '';
}

export function localDatabaseUrl() {
  return `postgresql://${appRole}@${host}:${port}/${database}?schema=public`;
}

export function isLocalDatabaseRunning() {
  if (!existsSync(join(dataDirectory, 'PG_VERSION'))) return false;
  const pgCtl = findPostgresTool('pg_ctl');
  const status = spawnSync(pgCtl, ['status', '-D', dataDirectory], { encoding: 'utf8', windowsHide: true });
  return status.status === 0;
}

export function ensureLocalDatabase() {
  const pgCtl = findPostgresTool('pg_ctl');
  const initDb = findPostgresTool('initdb');
  const createUser = findPostgresTool('createuser');
  const createDb = findPostgresTool('createdb');
  const psql = findPostgresTool('psql');

  mkdirSync(localRoot, { recursive: true });
  if (!existsSync(join(dataDirectory, 'PG_VERSION'))) {
    if (existsSync(dataDirectory) && readdirSync(dataDirectory).length > 0) {
      throw new Error(`The local PostgreSQL directory exists but is not initialized: ${dataDirectory}. It was left untouched.`);
    }
    run(initDb, ['-D', dataDirectory, '-U', 'postgres', '--auth=trust', '--encoding=UTF8']);
  }

  if (!isLocalDatabaseRunning()) {
    run(pgCtl, ['-D', dataDirectory, '-l', logFile, '-o', `-h ${host} -p ${port}`, 'start']);
  }

  const roleExists = run(psql, ['-h', host, '-p', port, '-U', 'postgres', '-d', 'postgres', '-Atqc', `SELECT 1 FROM pg_roles WHERE rolname='${appRole}'`], { capture: true });
  if (roleExists !== '1') {
    run(createUser, ['-h', host, '-p', port, '-U', 'postgres', '--no-superuser', '--no-createdb', '--no-createrole', '--login', appRole]);
  }

  const databaseExists = run(psql, ['-h', host, '-p', port, '-U', 'postgres', '-d', 'postgres', '-Atqc', `SELECT 1 FROM pg_database WHERE datname='${database}'`], { capture: true });
  if (databaseExists !== '1') {
    run(createDb, ['-h', host, '-p', port, '-U', 'postgres', '-O', appRole, database]);
  }

  run(psql, ['-h', host, '-p', port, '-U', appRole, '-d', database, '-Atqc', 'SELECT 1'], { capture: true });
  return localDatabaseUrl();
}

export function stopLocalDatabase() {
  if (!existsSync(join(dataDirectory, 'PG_VERSION'))) return;
  const pgCtl = findPostgresTool('pg_ctl');
  if (isLocalDatabaseRunning()) run(pgCtl, ['-D', dataDirectory, '-m', 'fast', 'stop']);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv[2] === 'stop') {
      stopLocalDatabase();
      process.stdout.write('Local VORNIX PostgreSQL stopped. Data is preserved.\n');
    } else {
      const url = ensureLocalDatabase();
      process.stdout.write(`Local VORNIX PostgreSQL is ready at 127.0.0.1:${port}.\n${url.replace(/:\/\/[^@]+@/, '://***@')}\n`);
    }
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'Could not prepare local PostgreSQL.'}\n`);
    process.exitCode = 1;
  }
}
