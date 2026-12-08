import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { assertLocalHostArguments, createAdminBootstrapEnvironment, createLocalRuntimeEnvironment, databaseEnvironmentForMigrations, resolveLocalPort } from '../../scripts/local-runtime.mjs';
import * as localRuntime from '../../scripts/local-runtime.mjs';

const temporaryDirectories: string[] = [];

function makeLocalDirectory() {
  const directory = mkdtempSync(join(tmpdir(), 'vornix-runtime-test-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe('local application runtime environment', () => {
  it('points Neon administrator bootstrap back to the Neon development app by default', () => {
    const environment = createAdminBootstrapEnvironment({
      directory: makeLocalDirectory(),
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'development',
        DATABASE_URL: 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require',
        DATABASE_URL_UNPOOLED: 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require',
        CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
        MONITORING_AGENT_API_KEY: 'b'.repeat(32),
        NEXTAUTH_SECRET: 'c'.repeat(32),
      },
    });

    expect(environment.PORT).toBe('3002');
    expect(environment.NEXTAUTH_URL).toBe('http://localhost:3002');
  });

  it('binds local app commands to loopback and rejects network exposure', () => {
    expect(assertLocalHostArguments(['--port', '3001'])).toEqual(['--port', '3001', '--hostname', '127.0.0.1']);
    expect(assertLocalHostArguments(['--hostname', 'localhost'])).toEqual(['--hostname', 'localhost']);
    expect(() => assertLocalHostArguments(['--hostname', '0.0.0.0'])).toThrow('only bind to the local computer');
    expect(() => assertLocalHostArguments(['--hostname=0.0.0.0'])).toThrow('only bind to the local computer');
  });

  it('keeps local authentication and public URLs aligned with the selected port and Next dev host', () => {
    expect(resolveLocalPort(['--port', '3001'], {})).toBe(3001);
    expect(resolveLocalPort(['-p=4300'], {})).toBe(4300);
    expect(resolveLocalPort([], { PORT: '3123' })).toBe(3123);
    expect(() => resolveLocalPort(['--port', '70000'], {})).toThrow('between 1 and 65535');
    const environment = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      databaseUrl: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public',
      port: 3001,
      sourceEnvironment: {
        NEXTAUTH_URL: 'http://127.0.0.1:3000',
        NEXT_PUBLIC_APP_URL: 'http://localhost:3000',
      },
    });
    expect(environment.PORT).toBe('3001');
    expect(environment.NEXTAUTH_URL).toBe('http://localhost:3001');
    expect(environment.NEXT_PUBLIC_APP_URL).toBe('http://localhost:3001');
  });

  it('isolates concurrent development servers by database mode and port', () => {
    const local = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      databaseUrl: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public',
      port: 3001,
      development: true,
      sourceEnvironment: {},
    });
    const neon = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      port: 3002,
      development: true,
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'development',
        DATABASE_URL: 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require',
        DATABASE_URL_UNPOOLED: 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require',
        CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
        MONITORING_AGENT_API_KEY: 'b'.repeat(32),
        NEXTAUTH_SECRET: 'c'.repeat(32),
      },
    });

    expect(local.NEXT_DIST_DIR).toBe('.next-dev-local-3001');
    expect(neon.NEXT_DIST_DIR).toBe('.next-dev-neon-3002');
    expect(local.NEXT_DIST_DIR).not.toBe(neon.NEXT_DIST_DIR);
  });

  it('preserves an explicitly configured development output directory', () => {
    const environment = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      databaseUrl: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public',
      port: 4317,
      development: true,
      sourceEnvironment: { NEXT_DIST_DIR: '.next-e2e' },
    });

    expect(environment.NEXT_DIST_DIR).toBe('.next-e2e');
  });

  it('forces the loopback database even when a remote URL is configured', () => {
    const localUrl = 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public';
    const environment = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      databaseUrl: localUrl,
      sourceEnvironment: {
        DATABASE_URL: 'postgresql://remote.example.invalid/production',
        NEXTAUTH_SECRET: 'test-only-secret-with-more-than-thirty-two-characters',
      },
    });

    expect(environment.DATABASE_URL).toBe(localUrl);
    expect(environment.NEXTAUTH_URL).toBe('http://localhost:3000');
    expect(environment.NEXT_PUBLIC_APP_URL).toBe('http://localhost:3000');
    expect(environment.NEXTAUTH_SECRET).toBe('test-only-secret-with-more-than-thirty-two-characters');
    expect(environment.DATABASE_URL_UNPOOLED).toBe(localUrl);
    expect(environment.VORNIX_DATABASE_MODE).toBe('local');
  });

  it('uses Neon pooled traffic and the direct URL only on the development branch', () => {
    const pooledUrl = 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const directUrl = 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const environment = createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      databaseUrl: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public',
      port: 3000,
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'development',
        DATABASE_URL: pooledUrl,
        DATABASE_URL_UNPOOLED: directUrl,
        CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
        MONITORING_AGENT_API_KEY: 'b'.repeat(32),
        NEXTAUTH_SECRET: 'c'.repeat(32),
      },
    });

    expect(environment.VORNIX_DATABASE_MODE).toBe('neon');
    expect(environment.DATABASE_URL).toBe(pooledUrl);
    expect(environment.DATABASE_URL_UNPOOLED).toBe(directUrl);
  });

  it('uses the direct Neon URL for migrations without changing the pooled app URL', () => {
    const pooledUrl = 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const directUrl = 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const runtimeEnvironment = {
      VORNIX_DATABASE_MODE: 'neon',
      NEON_BRANCH: 'development',
      DATABASE_URL: pooledUrl,
      DATABASE_URL_UNPOOLED: directUrl,
    };

    const migrationEnvironment = databaseEnvironmentForMigrations(runtimeEnvironment);

    expect(runtimeEnvironment.DATABASE_URL).toBe(pooledUrl);
    expect(migrationEnvironment.DATABASE_URL).toBe(directUrl);
    expect(migrationEnvironment.DATABASE_URL_UNPOOLED).toBe(directUrl);
  });

  it('targets the guarded direct Neon development URL for the super-admin bootstrap', () => {
    const pooledUrl = 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const directUrl = 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require';
    const prepareAdminBootstrap = (localRuntime as Record<string, unknown>).createAdminBootstrapEnvironment as
      ((input: { directory: string; sourceEnvironment: Record<string, string> }) => Record<string, string>) | undefined;

    expect(prepareAdminBootstrap).toBeTypeOf('function');
    if (!prepareAdminBootstrap) return;

    const environment = prepareAdminBootstrap({
      directory: makeLocalDirectory(),
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'development',
        DATABASE_URL: pooledUrl,
        DATABASE_URL_UNPOOLED: directUrl,
      },
    });

    expect(environment.VORNIX_DATABASE_MODE).toBe('neon');
    expect(environment.NEON_BRANCH).toBe('development');
    expect(environment.DATABASE_URL).toBe(directUrl);
    expect(() => prepareAdminBootstrap({
      directory: makeLocalDirectory(),
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'production',
        DATABASE_URL: pooledUrl,
        DATABASE_URL_UNPOOLED: directUrl,
      },
    })).toThrow('development branch');
  });

  it('refuses to run in Neon mode when the configured branch is production', () => {
    expect(() => createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'production',
        DATABASE_URL: 'postgresql://owner:password@ep-vornix-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require',
        DATABASE_URL_UNPOOLED: 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require',
        CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
        MONITORING_AGENT_API_KEY: 'b'.repeat(32),
        NEXTAUTH_SECRET: 'c'.repeat(32),
      },
    })).toThrow('development branch');
  });

  it('refuses Neon mode when the app URL is not pooled or not Neon', () => {
    expect(() => createLocalRuntimeEnvironment({
      directory: makeLocalDirectory(),
      sourceEnvironment: {
        VORNIX_DATABASE_MODE: 'neon',
        NEON_BRANCH: 'development',
        DATABASE_URL: 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require',
        DATABASE_URL_UNPOOLED: 'postgresql://owner:password@ep-vornix.us-east-2.aws.neon.tech/neondb?sslmode=require',
        CREDENTIAL_ENCRYPTION_KEY: 'a'.repeat(64),
        MONITORING_AGENT_API_KEY: 'b'.repeat(32),
        NEXTAUTH_SECRET: 'c'.repeat(32),
      },
    })).toThrow('pooled Neon DATABASE_URL');
  });

  it('creates stable local-only encryption and agent keys when none are configured', () => {
    const directory = makeLocalDirectory();
    const environment = createLocalRuntimeEnvironment({
      directory,
      databaseUrl: 'postgresql://vornix_app@127.0.0.1:55432/vornix_dev?schema=public',
      sourceEnvironment: {},
    });
    const encryptionKey = readFileSync(join(directory, 'credential-encryption.key'), 'utf8').trim();
    const agentKey = readFileSync(join(directory, 'monitoring-agent.key'), 'utf8').trim();
    const authKey = readFileSync(join(directory, 'nextauth-secret.key'), 'utf8').trim();

    expect(environment.CREDENTIAL_ENCRYPTION_KEY).toBe(encryptionKey);
    expect(encryptionKey).toMatch(/^[a-f\d]{64}$/i);
    expect(environment.MONITORING_AGENT_API_KEY).toBe(agentKey);
    expect(agentKey.length).toBeGreaterThanOrEqual(32);
    expect(environment.NEXTAUTH_SECRET).toBe(authKey);
    expect(authKey.length).toBeGreaterThanOrEqual(32);
  });
});
