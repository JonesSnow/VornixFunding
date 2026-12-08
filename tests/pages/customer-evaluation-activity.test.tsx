import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import EvaluationActivityPage from '@/app/customer/(routes)/evaluations/[evaluationId]/page';

const { getPrisma } = vi.hoisted(() => ({ getPrisma: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ getPrisma }));
vi.mock('@/lib/auth', () => ({ authOptions: {} }));
vi.mock('next-auth', () => ({ getServerSession: () => ({ user: { id: 'owner', role: 'CUSTOMER' } }) }));
vi.mock('@/lib/evaluations/return-offer', () => ({ getReturnOffer: async () => null }));

it('opens the owned timeline and shows the closing snapshot and decision for the linked allocation', async () => {
  const assignedAt = new Date('2026-10-01T12:00:00Z');
  const releasedAt = new Date('2026-10-11T12:00:00Z');
  const tx = {
    evaluation: { findFirst: vi.fn().mockResolvedValue({
      id: 'evaluation', status: 'FAILED', phase: 'EVALUATION', currentStage: 'ONE', accountId: 'reused',
      createdAt: assignedAt, completionDate: releasedAt, violations: [],
      product: { name: 'Programme', currency: 'USD', stages: [] },
      allocations: [{ id: 'released', accountId: 'reused', phase: 'EVALUATION', stage: 'ONE', assignedAt, releasedAt,
        account: { login: 'FOREIGN-1234', customerId: 'new-customer', monitoringStatus: 'HEALTHY' } }],
    }) },
    accountSnapshot: { findFirst: vi.fn().mockResolvedValue({ id: 'final', timestamp: releasedAt, equity: 4500, balance: 4900, profit: -400, currency: 'USD', terminalConnected: true }) },
    riskCalculation: { findUnique: vi.fn().mockResolvedValue({ snapshotId: 'final', status: 'BREACHED', calculatedAt: releasedAt, rulebookVersion: 'test', result: { dailyFloor: 4800, overallFloor: 4500 } }) },
    mT5Position: { findMany: vi.fn() },
    mT5Deal: { findMany: vi.fn().mockResolvedValue([]), aggregate: vi.fn().mockResolvedValue({ _sum: {} }) },
  };
  getPrisma.mockReturnValue({ $transaction: (read: (value: typeof tx) => unknown) => read(tx) });
  const html = renderToStaticMarkup(await EvaluationActivityPage({
    params: Promise.resolve({ evaluationId: 'evaluation' }), searchParams: Promise.resolve({ allocation: 'released' }),
  }));
  expect(html).toContain('Evaluation timeline');
  expect(tx.evaluation.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'evaluation', customerId: 'owner' } }));
  expect(tx.accountSnapshot.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { accountId: 'reused', timestamp: { gte: assignedAt, lte: releasedAt } } }));
  expect(tx.riskCalculation.findUnique).toHaveBeenCalledWith(expect.objectContaining({ where: { evaluationId_snapshotId: { evaluationId: 'evaluation', snapshotId: 'final' } } }));
  expect(tx.mT5Position.findMany).not.toHaveBeenCalled();
  expect(html).not.toContain('1234');
  expect(html).toContain('Loss limits');
  expect(html).not.toContain('Rulebook test');
  expect(html).toContain('$4,800.00');
  expect(html).toContain(releasedAt.toISOString());
});
