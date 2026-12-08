import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

export function isMonitoringAgentKeyConfigured(): boolean {
  return Boolean(process.env.MONITORING_AGENT_API_KEY && process.env.MONITORING_AGENT_API_KEY.length >= 32);
}

export function isAuthorizedMonitoringAgent(request: NextRequest): boolean {
  const configured = process.env.MONITORING_AGENT_API_KEY;
  if (!configured || configured.length < 32) return false;
  const header = request.headers.get('authorization') ?? '';
  if (!header.startsWith('Bearer ')) return false;
  const supplied = header.slice(7);
  if (!supplied || supplied.length > 512) return false;
  const expectedDigest = createHash('sha256').update(configured).digest();
  const suppliedDigest = createHash('sha256').update(supplied).digest();
  return timingSafeEqual(expectedDigest, suppliedDigest);
}
