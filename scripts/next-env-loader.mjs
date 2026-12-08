import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { loadEnvConfig } = require('@next/env');

/** @param {'development'|'production'|'test'} mode @param {Record<string,string|undefined>} environment */
export function setNextEnvironmentMode(mode, environment = process.env) {
  if (!['development', 'production', 'test'].includes(mode)) {
    throw new Error('Next.js must use development, production or test mode.');
  }
  environment.NODE_ENV = mode;
}

export { loadEnvConfig };
