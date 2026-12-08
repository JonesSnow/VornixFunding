import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ensureLocalDatabase } from './local-postgres.mjs';

function localSecret(sourceEnvironment, directory, environmentName, filename) {
  const configured = sourceEnvironment[environmentName];
  if (configured) return configured;

  const path = join(directory, filename);
  if (existsSync(path)) return readFileSync(path, 'utf8').trim();

  const value = randomBytes(32).toString('hex');
  try {
    writeFileSync(path, `${value}\n`, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    return value;
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') {
      return readFileSync(path, 'utf8').trim();
    }
    throw error;
  }
}

function parseNeonPostgresUrl(value, variableName) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${variableName} must be a valid Neon PostgreSQL URL.`);
  }

  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname.toLowerCase().endsWith('.neon.tech')) {
    throw new Error(`${variableName} must point to a Neon PostgreSQL endpoint.`);
  }
  if (!['require', 'verify-full'].includes(url.searchParams.get('sslmode')?.toLowerCase() ?? '')) {
    throw new Error(`${variableName} must require TLS with sslmode=require or verify-full.`);
  }

  return url;
}

export function neonDevelopmentDatabaseUrls(sourceEnvironment = process.env) {
  if (sourceEnvironment.NEON_BRANCH?.trim().toLowerCase() !== 'development') {
    throw new Error('Neon database mode is restricted to the development branch.');
  }

  const pooledUrl = parseNeonPostgresUrl(sourceEnvironment.DATABASE_URL?.trim(), 'DATABASE_URL');
  const directUrl = parseNeonPostgresUrl(sourceEnvironment.DATABASE_URL_UNPOOLED?.trim(), 'DATABASE_URL_UNPOOLED');
  if (!pooledUrl.hostname.toLowerCase().includes('-pooler.')) {
    throw new Error('Neon mode requires a pooled Neon DATABASE_URL for application traffic.');
  }
  if (directUrl.hostname.toLowerCase().includes('-pooler.')) {
    throw new Error('Neon migrations require a direct, unpooled DATABASE_URL_UNPOOLED.');
  }

  return {
    databaseUrl: sourceEnvironment.DATABASE_URL.trim(),
    directUrl: sourceEnvironment.DATABASE_URL_UNPOOLED.trim(),
  };
}

export function databaseEnvironmentForMigrations(runtimeEnvironment) {
  const mode = runtimeEnvironment.VORNIX_DATABASE_MODE?.trim().toLowerCase() || 'local';
  if (mode === 'neon') {
    const { directUrl } = neonDevelopmentDatabaseUrls(runtimeEnvironment);
    return { ...runtimeEnvironment, DATABASE_URL: directUrl };
  }
  if (mode === 'local') return { ...runtimeEnvironment };
  throw new Error('VORNIX_DATABASE_MODE must be either local or neon.');
}

export function createAdminBootstrapEnvironment({ directory, sourceEnvironment = process.env } = {}) {
  const databaseMode = sourceEnvironment.VORNIX_DATABASE_MODE?.trim().toLowerCase() || 'local';
  const defaultPort = sourceEnvironment.PORT?.trim()
    ? undefined
    : databaseMode === 'neon' ? 3002 : 3000;
  const runtimeEnvironment = createLocalRuntimeEnvironment({ directory, port: defaultPort, sourceEnvironment });
  return databaseEnvironmentForMigrations(runtimeEnvironment);
}

export function createLocalRuntimeEnvironment({
  directory = join(process.cwd(), '.local-vornix'),
  databaseUrl,
  port,
  development = false,
  sourceEnvironment = process.env,
} = {}) {
  mkdirSync(directory, { recursive: true });
  const databaseMode = sourceEnvironment.VORNIX_DATABASE_MODE?.trim().toLowerCase() || 'local';
  let runtimeDatabaseUrl;
  let migrationDatabaseUrl;
  if (databaseMode === 'local') {
    runtimeDatabaseUrl = databaseUrl ?? ensureLocalDatabase();
    migrationDatabaseUrl = runtimeDatabaseUrl;
  } else if (databaseMode === 'neon') {
    const neonUrls = neonDevelopmentDatabaseUrls(sourceEnvironment);
    runtimeDatabaseUrl = neonUrls.databaseUrl;
    migrationDatabaseUrl = neonUrls.directUrl;
  } else {
    throw new Error('VORNIX_DATABASE_MODE must be either local or neon.');
  }
  const localPort = port ?? resolveLocalPort([], sourceEnvironment);
  const nextDistDir = sourceEnvironment.NEXT_DIST_DIR?.trim()
    || (development ? `.next-dev-${databaseMode}-${localPort}` : undefined);
  const localAppUrl = `http://localhost:${localPort}`;
  const encryptionKey = localSecret(sourceEnvironment, directory, 'CREDENTIAL_ENCRYPTION_KEY', 'credential-encryption.key');
  const agentKey = localSecret(sourceEnvironment, directory, 'MONITORING_AGENT_API_KEY', 'monitoring-agent.key');
  const authSecret = localSecret(sourceEnvironment, directory, 'NEXTAUTH_SECRET', 'nextauth-secret.key');

  if (!/^[0-9a-f]{64}$/i.test(encryptionKey) || agentKey.length < 32 || authSecret.length < 32) {
    throw new Error('Local VORNIX secrets are invalid. Check local secret configuration.');
  }

  return {
    ...sourceEnvironment,
    VORNIX_DATABASE_MODE: databaseMode,
    DATABASE_URL: runtimeDatabaseUrl,
    DATABASE_URL_UNPOOLED: migrationDatabaseUrl,
    CREDENTIAL_ENCRYPTION_KEY: encryptionKey,
    MONITORING_AGENT_API_KEY: agentKey,
    NEXTAUTH_SECRET: authSecret,
    NEXTAUTH_URL: localAppUrl,
    NEXT_PUBLIC_APP_URL: localAppUrl,
    PORT: String(localPort),
    ...(nextDistDir ? { NEXT_DIST_DIR: nextDistDir } : {}),
  };
}

export function resolveLocalPort(argumentsList, sourceEnvironment = process.env) {
  let configuredPort = sourceEnvironment.PORT || '3000';
  for (let index = 0; index < argumentsList.length; index += 1) {
    const argument = argumentsList[index];
    if (argument === '-p' || argument === '--port') {
      configuredPort = argumentsList[index + 1] ?? '';
      index += 1;
      continue;
    }
    const portMatch = /^(?:--port|-p)=(.*)$/.exec(argument);
    if (portMatch) configuredPort = portMatch[1];
  }

  if (!/^\d+$/.test(String(configuredPort))) {
    throw new Error('The local VORNIX port must be a whole number between 1 and 65535.');
  }
  const port = Number(configuredPort);
  if (!Number.isSafeInteger(port) || port < 1 || port > 65535) {
    throw new Error('The local VORNIX port must be a whole number between 1 and 65535.');
  }
  return port;
}

export function assertLocalHostArguments(argumentsList) {
  const args = [...argumentsList];
  const localHosts = new Set(['127.0.0.1', 'localhost', '::1']);
  let configuredHost = false;

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === '-H' || argument === '--hostname') {
      const host = args[index + 1];
      if (!host || host.startsWith('-') || !localHosts.has(host)) {
        throw new Error('VORNIX local application commands can only bind to the local computer.');
      }
      configuredHost = true;
      index += 1;
      continue;
    }

    const hostMatch = /^(?:--hostname|-H)=(.*)$/.exec(argument);
    if (hostMatch) {
      if (!localHosts.has(hostMatch[1])) {
        throw new Error('VORNIX local application commands can only bind to the local computer.');
      }
      configuredHost = true;
    }
  }

  if (!configuredHost) args.push('--hostname', '127.0.0.1');
  return args;
}
