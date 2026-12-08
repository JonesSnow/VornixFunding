import { afterEach, expect, it, vi } from 'vitest';
import { mt5AccessAction, mt5AccessInstructions } from '@/lib/email/mt5-access';
import { buildBrandedEmail } from '@/lib/email/templates';

afterEach(() => vi.unstubAllEnvs());

it('includes the correct evaluation link in both email formats', () => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://127.0.0.1:3002');
  const action = mt5AccessAction('order/evaluation', true);
  expect(action?.url).toBe('http://127.0.0.1:3002/customer/account?evaluation=order%2Fevaluation');
  const mail = buildBrandedEmail('Ready', [], action);
  expect(action?.label).toBe('View my account status');
  expect(mt5AccessInstructions).toMatch(/account email contains the MT5 login, server and master password/i);
  expect(mail.text).toContain(action!.url);
});

it('skips an unencrypted external link', () => {
  vi.stubEnv('NEXT_PUBLIC_APP_URL', 'http://example.test');
  expect(mt5AccessAction('evaluation', false)).toBeUndefined();
});
