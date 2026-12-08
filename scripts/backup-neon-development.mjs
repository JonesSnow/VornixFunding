import { spawnSync } from 'node:child_process';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { neonDevelopmentDatabaseUrls } from './local-runtime.mjs';
import { assertNeonDevelopmentTarget, verifyLinkedNeonEndpoint } from './reconcile-rulebook-products.mjs';

function neonJson(args) {
  const executable = process.platform === 'win32' ? (process.env.ComSpec ?? 'cmd.exe') : 'neon';
  const commandArgs = process.platform === 'win32' ? ['/d', '/s', '/c', 'neon.cmd', ...args] : args;
  const result = spawnSync(executable, commandArgs, { encoding: 'utf8', windowsHide: true });
  if (result.error || result.status !== 0) throw new Error('Neon CLI could not create or verify the development backup branch.');
  try { return JSON.parse(result.stdout); }
  catch { throw new Error('Neon CLI returned unreadable backup branch details.'); }
}

try {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  if (process.env.VORNIX_DATABASE_MODE?.trim().toLowerCase() !== 'neon') {
    throw new Error('Neon backup is restricted to the configured development database mode.');
  }
  neonDevelopmentDatabaseUrls(process.env);
  const identity = verifyLinkedNeonEndpoint(process.env);
  assertNeonDevelopmentTarget(process.env, identity);
  const stamp = new Date().toISOString().replaceAll(/[^0-9]/g, '').slice(0, 14);
  const name = `vornix-development-backup-${stamp}`;
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const result = neonJson([
    'branches', 'create', '--project-id', identity.projectId,
    '--parent', identity.branchId, '--name', name,
    '--no-compute', '--no-secrets', '--expires-at', expiresAt,
    '--output', 'json',
  ]);
  const branch = result.branch ?? result;
  if (branch.parent_id !== identity.branchId || branch.project_id !== identity.projectId || branch.name !== name) {
    throw new Error('Neon returned a branch outside the verified VORNIX development target. Review it in the Neon console.');
  }
  const verified = neonJson(['branches', 'get', branch.id, '--project-id', identity.projectId, '--output', 'json']);
  if (verified.id !== branch.id || verified.parent_id !== identity.branchId || verified.current_state !== 'ready') {
    throw new Error('The Neon development backup branch was created but is not ready yet. Check its status before migrating.');
  }
  process.stdout.write(`Neon development backup branch is ready: ${verified.name} (${verified.id}), expires ${verified.expires_at}.\n`);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : 'Neon development backup failed.'}\n`);
  process.exitCode = 1;
}
