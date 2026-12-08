import nodemailer from 'nodemailer';
import { join } from 'node:path';
import { EMAIL_LOGO_CID } from './templates';

export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html?: string;
};

export class EmailNotConfiguredError extends Error {
  constructor() {
    super('Email delivery is not configured.');
    this.name = 'EmailNotConfiguredError';
  }
}

type SmtpConfiguration = {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  password: string;
  from: string;
};

export function getSmtpConfiguration(): SmtpConfiguration | null {
  const user = process.env.SMTP_USER?.trim();
  const password = process.env.SMTP_APP_PASSWORD?.replace(/\s/g, '');
  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const configuredSecure = process.env.SMTP_SECURE?.trim().toLowerCase();

  if (!user || !password || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  if (configuredSecure && configuredSecure !== 'true' && configuredSecure !== 'false') return null;

  return {
    host,
    port,
    secure: configuredSecure ? configuredSecure === 'true' : port === 465,
    user,
    password,
    from: process.env.EMAIL_FROM?.trim() || user,
  };
}

export function isEmailDeliveryConfigured(): boolean {
  return getSmtpConfiguration() !== null;
}

export async function sendEmailMessage(message: EmailMessage): Promise<void> {
  const configuration = getSmtpConfiguration();
  if (!configuration) throw new EmailNotConfiguredError();

  const transport = nodemailer.createTransport({
    host: configuration.host,
    port: configuration.port,
    secure: configuration.secure,
    auth: { user: configuration.user, pass: configuration.password },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  try {
    await transport.sendMail({
      from: { name: 'VORNIX', address: configuration.from },
      to: message.to,
      subject: message.subject,
      text: message.text,
      ...(message.html ? { html: message.html } : {}),
      ...(message.html?.includes(`cid:${EMAIL_LOGO_CID}`) ? { attachments: [{ filename: 'vornix-logo.png', path: join(process.cwd(), 'public', 'brand', 'vornix-email.png'), cid: EMAIL_LOGO_CID }] } : {}),
    });
  } finally {
    transport.close();
  }
}
