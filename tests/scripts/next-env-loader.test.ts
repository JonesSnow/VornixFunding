import { expect, it } from 'vitest';
import { loadEnvConfig } from '../../scripts/next-env-loader.mjs';

it('exposes Next env loading through Node 26 ESM', () => {
  expect(loadEnvConfig).toBeTypeOf('function');
});

it('sets the selected standard Next.js mode before environment loading', async () => {
  const { setNextEnvironmentMode } = await import('../../scripts/next-env-loader.mjs');
  const environment = { NODE_ENV: 'development' };
  setNextEnvironmentMode('production', environment);
  expect(environment.NODE_ENV).toBe('production');
});