import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as customerRefund } from '@/app/api/customer/refunds/route';
import { POST as adminRefund } from '@/app/api/admin/refunds/route';
import { POST as adminSettlement } from '@/app/api/admin/refunds/settlement/route';

describe('fees-final policy', () => {
  it('does not accept customer refund requests', async () => {
    const response = await customerRefund(new NextRequest('http://127.0.0.1/api/customer/refunds', { method: 'POST' }));
    expect(response.status).toBe(410);
  });

  it('does not accept admin refund decisions or settlement', async () => {
    const decision = await adminRefund(new NextRequest('http://127.0.0.1/api/admin/refunds', { method: 'POST' }));
    const settlement = await adminSettlement(new NextRequest('http://127.0.0.1/api/admin/refunds/settlement', { method: 'POST' }));
    expect(decision.status).toBe(410);
    expect(settlement.status).toBe(410);
  });
});
