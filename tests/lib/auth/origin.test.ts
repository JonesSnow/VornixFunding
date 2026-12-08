import { describe, expect, it } from 'vitest';
import { isTrustedSameOriginMutation } from '@/lib/auth/origin';

describe('admin mutation origin check', () => {
  it('accepts the request origin', () => {
    expect(isTrustedSameOriginMutation('https://vornix.example/api/admin/users', 'https://vornix.example')).toBe(true);
  });

  it('rejects a sibling-site origin and a missing origin', () => {
    expect(isTrustedSameOriginMutation('https://vornix.example/api/admin/users', 'https://attacker.example')).toBe(false);
    expect(isTrustedSameOriginMutation('https://vornix.example/api/admin/users', null)).toBe(false);
  });

  it('accepts the configured public origin when a reverse proxy rewrites the request URL', () => {
    expect(isTrustedSameOriginMutation('http://internal:3000/api/admin/users', 'https://vornix.example', 'https://vornix.example')).toBe(true);
  });

  it('accepts both names for this PC at the same port without trusting another local service', () => {
    expect(isTrustedSameOriginMutation('http://localhost:4317/api/admin/accounts', 'http://127.0.0.1:4317')).toBe(true);
    expect(isTrustedSameOriginMutation('http://localhost:4317/api/admin/accounts', 'http://127.0.0.1:9000')).toBe(false);
    expect(isTrustedSameOriginMutation('https://vornix.example/api/admin/accounts', 'http://127.0.0.1:4317')).toBe(false);
  });
});
