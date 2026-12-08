import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  getPrisma: vi.fn(),
  getUserIdFromSession: vi.fn(),
  getUserRoleFromSession: vi.fn(),
  recordManualRuleFinding: vi.fn(),
  confirmRuleViolationAndFailEvaluation: vi.fn(),
}));

vi.mock('@/lib/prisma', () => ({
  getPrisma: mocks.getPrisma,
  getUserIdFromSession: mocks.getUserIdFromSession,
  getUserRoleFromSession: mocks.getUserRoleFromSession,
}));
vi.mock('@/lib/evaluations/manual-review', () => ({
  recordManualRuleFinding: mocks.recordManualRuleFinding,
  confirmRuleViolationAndFailEvaluation: mocks.confirmRuleViolationAndFailEvaluation,
}));

import { POST } from '@/app/api/admin/violations/route';

function request(body: unknown) {
  return new NextRequest('http://localhost/api/admin/violations', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('admin manual rule review API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getPrisma.mockReturnValue({});
    mocks.getUserIdFromSession.mockResolvedValue('admin-1');
    mocks.getUserRoleFromSession.mockResolvedValue('ADMIN');
    mocks.recordManualRuleFinding.mockResolvedValue({ success: true, violation: { id: 'violation-1' } });
    mocks.confirmRuleViolationAndFailEvaluation.mockResolvedValue({ success: true, evaluation: { id: 'evaluation-1', status: 'FAILED' }, emailDelivery: 'sent' });
  });

  it('records a finding only for an authorized admin', async () => {
    const response = await POST(request({
      action: 'record', evaluationId: 'evaluation-1', type: 'DAILY_LOSS', severity: 'HIGH',
      reason: 'The account crossed its documented limit.', evidence: 'Snapshot ref 123 showed equity below the saved floor.',
    }));

    expect(response.status).toBe(201);
    expect(mocks.recordManualRuleFinding).toHaveBeenCalledWith(expect.objectContaining({
      evaluationId: 'evaluation-1', adminId: 'admin-1', type: 'DAILY_LOSS', severity: 'HIGH',
    }));
  });

  it('refuses to record a finding for a customer role', async () => {
    mocks.getUserRoleFromSession.mockResolvedValue('CUSTOMER');

    const response = await POST(request({ action: 'record', evaluationId: 'evaluation-1' }));

    expect(response.status).toBe(403);
    expect(mocks.recordManualRuleFinding).not.toHaveBeenCalled();
  });

  it('requires a reviewed violation and a decision note to confirm failure', async () => {
    const response = await POST(request({
      action: 'confirm_failure', violationId: 'violation-1', decisionNote: 'I reviewed the source evidence and confirmed the breach.',
    }));

    expect(response.status).toBe(200);
    expect(mocks.confirmRuleViolationAndFailEvaluation).toHaveBeenCalledWith({
      violationId: 'violation-1', adminId: 'admin-1', decisionNote: 'I reviewed the source evidence and confirmed the breach.',
    });
  });

  it('does not silently apply an unknown risk action', async () => {
    const response = await POST(request({ action: 'auto_fail', evaluationId: 'evaluation-1' }));

    expect(response.status).toBe(400);
    expect(mocks.recordManualRuleFinding).not.toHaveBeenCalled();
    expect(mocks.confirmRuleViolationAndFailEvaluation).not.toHaveBeenCalled();
  });
});
