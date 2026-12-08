import { afterEach, expect, it, vi } from 'vitest';

const smtp = vi.hoisted(() => ({ createTransport: vi.fn(), sendMail: vi.fn(), close: vi.fn() }));
vi.mock('nodemailer', () => ({ default: { createTransport: smtp.createTransport } }));

import { buildBrandedEmail, buildOtpEmail, EMAIL_LOGO_CID } from '@/lib/email/templates';
import { sendEmailMessage } from '@/lib/email/mailer';

afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });

it('uses the VORNIX artwork and escapes customer-facing email content', () => {
  const mail = buildBrandedEmail('<Welcome>', ['Hello <trader>'], { label: 'Continue', url: 'https://example.test/' });
  expect(mail.html).toContain(`cid:${EMAIL_LOGO_CID}`);
  expect(mail.html).toContain('#FF6B4A');
  expect(mail.html).toContain('&lt;Welcome&gt;');
  expect(mail.html).toContain('&lt;trader&gt;');
  expect(mail.text).toContain('<Welcome>');
  expect(mail.html).not.toContain('Trading accounts use simulated funds');
  expect(mail.html).toContain('max-width:600px');
  expect(mail.html).toContain('role="presentation"');
  expect(mail.html).toContain('padding:14px 22px');
});

it('highlights a specific failure reason without allowing markup into the email', () => {
  const mail = buildBrandedEmail('Your evaluation did not pass', ['Reason: Daily loss <limit> reached.', 'Review your dashboard.']);
  expect(mail.html).toContain('>REASON</p>');
  expect(mail.html).toContain('Daily loss &lt;limit&gt; reached.');
  expect(mail.html).not.toContain('<limit>');
  expect(mail.text).toContain('Reason: Daily loss <limit> reached.');
});

it('makes a verification code legible and keeps account access details in the existing email contract', () => {
  const otp = buildOtpEmail('SIGN_UP', '123456');
  expect(otp.html).toContain('letter-spacing:0.22em">123456');
  expect(otp.text).toContain('123456');

  const account = buildBrandedEmail('Account assigned', ['MT5 login: 123456. Master password: a&b<secret>.']);
  expect(account.html).toContain('ACCOUNT ACCESS');
  expect(account.html).toContain('a&amp;b&lt;secret&gt;');
  expect(account.html).not.toContain('a&b<secret>');
  expect(account.text).toContain('Master password: a&b<secret>.');
  const platform = buildBrandedEmail('Account assigned', ['Broker: North <Demo>. Server: North-Demo-2.']);
  expect(platform.html).toContain('BROKER</strong><br>North &lt;Demo&gt;');
  expect(platform.html).toContain('SERVER</strong><br>North-Demo-2');
});

it('embeds the logo in branded mail without putting a localhost image URL in the message', async () => {
  vi.stubEnv('SMTP_USER', 'sender@example.test');
  vi.stubEnv('SMTP_APP_PASSWORD', 'test-only-password');
  smtp.createTransport.mockReturnValue({ sendMail: smtp.sendMail, close: smtp.close });
  smtp.sendMail.mockResolvedValue({});
  const content = buildBrandedEmail('Ready', ['Your account is ready.']);
  await sendEmailMessage({ to: 'trader@example.test', subject: 'Ready', ...content });
  expect(smtp.sendMail).toHaveBeenCalledWith(expect.objectContaining({
    attachments: [expect.objectContaining({ cid: EMAIL_LOGO_CID, filename: 'vornix-logo.png' })],
  }));
  expect(smtp.close).toHaveBeenCalledOnce();
});
