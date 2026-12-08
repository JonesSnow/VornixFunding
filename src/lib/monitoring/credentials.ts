import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const PREFIX = 'v1';

function getCredentialKey(): Buffer {
  const configured = process.env.CREDENTIAL_ENCRYPTION_KEY;
  if (!configured || !/^[0-9a-f]{64}$/i.test(configured)) {
    throw new Error('Credential encryption is not configured');
  }
  return Buffer.from(configured, 'hex');
}

export function encryptCredential(plaintext: string): string {
  if (typeof plaintext !== 'string' || plaintext.length === 0) throw new Error('Credential is required');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', getCredentialKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join(':');
}

export function decryptCredential(value: string): string {
  const [prefix, ivPart, tagPart, payload, ...rest] = value.split(':');
  if (prefix !== PREFIX || !ivPart || !tagPart || !payload || rest.length > 0) {
    throw new Error('Stored credential has an unsupported format');
  }
  const decipher = createDecipheriv('aes-256-gcm', getCredentialKey(), Buffer.from(ivPart, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(payload, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

export function isCredentialEncryptionConfigured(): boolean {
  return Boolean(process.env.CREDENTIAL_ENCRYPTION_KEY && /^[0-9a-f]{64}$/i.test(process.env.CREDENTIAL_ENCRYPTION_KEY));
}
