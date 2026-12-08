import { createHmac, timingSafeEqual } from 'node:crypto';

// Bind each session to the password that authenticated it, without putting the password hash in the JWT.
export function sessionCredentialTag(userId: string, passwordHash: string): string | null {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || !userId || !passwordHash) return null;
  return createHmac('sha256', secret).update(JSON.stringify(['vornix-session-v1', userId, passwordHash])).digest('hex');
}

export function matchesSessionCredential(userId: string, passwordHash: string, tag: unknown): boolean {
  if (typeof tag !== 'string' || !/^[a-f0-9]{64}$/.test(tag)) return false;
  const expected = sessionCredentialTag(userId, passwordHash);
  return expected !== null && timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(tag, 'hex'));
}
