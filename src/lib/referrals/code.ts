import { randomBytes } from 'node:crypto';

export function createReferralCode(): string {
  return randomBytes(6).toString('hex').toUpperCase();
}

export function normalizeReferralCode(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const code = input.trim().toUpperCase();
  return /^[A-F0-9]{12}$/.test(code) ? code : null;
}
