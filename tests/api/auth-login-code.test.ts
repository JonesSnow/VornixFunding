import { describe, expect, it } from 'vitest';
import { POST } from '@/app/api/auth/login-code/route';

describe('retired email-code sign-in endpoint', () => {
  it('does not send another code and directs callers to password sign-in', async () => {
    const response = await POST();

    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toMatchObject({
      error: 'Email codes are not used for sign-in. Continue with your email and password.',
    });
  });
});
