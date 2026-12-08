import { defineConfig } from 'vitest/config';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: {
    alias: {
      '@': resolve(projectRoot, './src'),
      '@/types': resolve(projectRoot, './src/types'),
      '@/lib': resolve(projectRoot, './src/lib'),
      '@/components': resolve(projectRoot, './src/components'),
      '@/auth': resolve(projectRoot, './src/lib/auth'),
      '@/db': resolve(projectRoot, './src/lib/db'),
      '@/mt5': resolve(projectRoot, './src/lib/mt5'),
      '@/payments': resolve(projectRoot, './src/lib/payments'),
      '@/rewards': resolve(projectRoot, './src/lib/rewards'),
      '@/risk': resolve(projectRoot, './src/lib/risk'),
      '@ui': resolve(projectRoot, './src/components'),
    },
  },
  test: {
    environment: 'node',
    globals: true,
    setupFiles: ['./vitest.setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**'],
    pool: 'threads',
    maxWorkers: 1,
    minWorkers: 1,
    fileParallelism: false,
    tsconfig: './tsconfig.json',
  },
});
