import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  isMockModeEnabled: vi.fn(),
  issueEmailOtp: vi.fn(),
  hash: vi.fn(),
}));

vi.mock('bcryptjs', () => ({ default: { hash: mocks.hash } }));
vi.mock('@/lib/prisma', () => ({ getPrisma: mocks.getPrisma, isMockModeEnabled: mocks.isMockModeEnabled }));
vi.mock('@/lib/email/otp', () => ({ issueEmailOtp: mocks.issueEmailOtp }));

import { POST } from '@/app/api/auth/register/route';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('POST /api/auth/register', () => {
  const user = { findUnique: vi.fn(), create: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPrisma.mockReturnValue({ user });
    mocks.isMockModeEnabled.mockReturnValue(false);
    mocks.hash.mockResolvedValue('bcrypt-hash');
    mocks.issueEmailOtp.mockResolvedValue({ status: 'sent' });
    user.findUnique.mockResolvedValue(null);
  });

  it('creates only a pending OTP challenge until email verification', async () => {
    const response = await POST(request({ name: 'Taylor', email: 'Taylor@example.com', password: 'strong-password' }));

    expect(response.status).toBe(202);
    expect(mocks.issueEmailOtp).toHaveBeenCalledWith({
      email: 'taylor@example.com', purpose: 'SIGN_UP', name: 'Taylor', passwordHash: 'bcrypt-hash',
    });
    expect(user.create).not.toHaveBeenCalled();
  });

  it('records a valid referral on the pending email challenge without creating a user', async () => {
    const referrer = { id: 'referrer-1', email: 'referrer@example.com', emailVerified: new Date(), role: 'CUSTOMER' };
    mocks.getPrisma.mockReturnValue({ user: { ...user, findUnique: vi.fn().mockResolvedValueOnce(null).mockResolvedValueOnce(referrer) }, referralCampaign: { findUnique: vi.fn().mockResolvedValue(null) } });
    const response = await POST(request({ email: 'new@example.com', password: 'strong-password', referralCode: 'ABCDEF123456' }));
    expect(response.status).toBe(202);
    expect(mocks.issueEmailOtp).toHaveBeenCalledWith(expect.objectContaining({ resourceId: 'referrer-1' }));
    expect(user.create).not.toHaveBeenCalled();
  });

  it('fails closed when email delivery is unavailable', async () => {
    mocks.issueEmailOtp.mockResolvedValue({ status: 'unavailable' });

    const response = await POST(request({ email: 'new@example.com', password: 'strong-password' }));

    expect(response.status).toBe(503);
    expect(user.create).not.toHaveBeenCalled();
  });

  it('returns a resend cooldown without creating an account', async () => {
    mocks.issueEmailOtp.mockResolvedValue({ status: 'rate_limited' });

    const response = await POST(request({ email: 'new@example.com', password: 'strong-password' }));

    expect(response.status).toBe(429);
    expect(user.create).not.toHaveBeenCalled();
  });

  it('rejects an address that already has an account', async () => {
    user.findUnique.mockResolvedValue({ id: 'existing-user' });

    const response = await POST(request({ email: 'existing@example.com', password: 'strong-password' }));

    expect(response.status).toBe(409);
    expect(mocks.issueEmailOtp).not.toHaveBeenCalled();
  });
});
