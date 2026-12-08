import { createRequire } from 'node:module';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';
import { createAdminBootstrapEnvironment } from './local-runtime.mjs';
import { bootstrapExistingSuperAdmin } from '../src/lib/auth/bootstrap-admin.mjs';

const require = createRequire(import.meta.url);
const { PrismaClient } = require('@prisma/client');

function askSecret(prompt) {
  if (!stdin.isTTY || typeof stdin.setRawMode !== 'function') {
    throw new Error('Run this command from an interactive PowerShell window so the password can be entered privately.');
  }

  return new Promise((resolve, reject) => {
    let value = '';
    stdout.write(prompt);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    const finish = (error) => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write('\n');
      if (error) reject(error);
      else resolve(value);
    };

    const onData = (input) => {
      for (const character of input) {
        if (character === '\u0003') return finish(new Error('Cancelled.'));
        if (character === '\r' || character === '\n') return finish();
        if (character === '\u007f' || character === '\b') {
          const characters = Array.from(value);
          characters.pop();
          value = characters.join('');
          stdout.write('\b \b');
        } else if (character >= ' ') {
          value += character;
          stdout.write('*');
        }
      }
    };

    stdin.on('data', onData);
  });
}

const prompt = createInterface({ input: stdin, output: stdout });
let prisma;

try {
  setNextEnvironmentMode('development');
  loadEnvConfig(process.cwd());
  const bootstrapEnvironment = createAdminBootstrapEnvironment({ sourceEnvironment: process.env });
  Object.assign(process.env, bootstrapEnvironment);
  const email = (await prompt.question('Verified VORNIX account email to promote: ')).trim().toLowerCase();
  prompt.close();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error('Enter a valid email address.');
  }

  const password = await askSecret('Current VORNIX password (hidden): ');

  prisma = new PrismaClient();
  const promoted = await bootstrapExistingSuperAdmin({ prisma, email, password });

  const databaseLabel = bootstrapEnvironment.VORNIX_DATABASE_MODE === 'neon'
    ? `Neon ${bootstrapEnvironment.NEON_BRANCH}`
    : 'Local PostgreSQL';
  stdout.write(`${databaseLabel} super administrator enabled: ${promoted.email}\n`);
  stdout.write(`Sign out of VORNIX, then sign in again at ${bootstrapEnvironment.NEXTAUTH_URL}/public/login. Your password was not changed or saved to a file.\n`);
} catch (error) {
  prompt.close();
  stdout.write(`${error instanceof Error ? error.message : 'Could not create the local administrator.'}\n`);
  process.exitCode = 1;
} finally {
  if (prisma) await prisma.$disconnect();
}
