import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { UserRole } from '@/types';
import {
  listConsolidationCandidates, createConsolidation, confirmConsolidation, failConsolidation,
  listConsolidations, getTreasuryAddress,
} from '@/lib/payments/sweep';

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HASH_PATTERN = /^0x[0-9a-fA-F]{64}$/;

function requireAdmin(role: string | null): NextResponse | null {
  if (role !== UserRole.SUPER_ADMIN && role !== UserRole.ADMIN) {
    return NextResponse.json({ error: 'Administrator access required' }, { status: 403 });
  }
  return null;
}

export async function GET(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  const adminError = requireAdmin(role);
  if (adminError) return adminError;

  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action');

  if (action === 'candidates') {
    const candidates = await listConsolidationCandidates();
    const treasury = getTreasuryAddress();
    return NextResponse.json({ treasuryAddress: treasury, candidates });
  }

  if (action === 'list') {
    const limit = Number(searchParams.get('limit') ?? 50);
    const consolidations = await listConsolidations(limit);
    return NextResponse.json({ consolidations });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
  const role = await getUserRoleFromSession(request);
  const adminError = requireAdmin(role);
  if (adminError) return adminError;

  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Local database unavailable' }, { status: 503 });

  const { searchParams } = new URL(request.url);
  const action = searchParams.get('action');
  const body = await request.json();

  if (action === 'create') {
    const { network, chainId, tokenContract, tokenDecimals, fromAddress, toAddress, amountRaw } = body;
    if (!network || typeof chainId !== 'number' || !fromAddress || !toAddress || !amountRaw) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }
    if (!ADDRESS_PATTERN.test(fromAddress) || !ADDRESS_PATTERN.test(toAddress)) {
      return NextResponse.json({ error: 'Invalid address format' }, { status: 400 });
    }
    try {
      const result = await createConsolidation({ network, chainId, tokenContract, tokenDecimals, fromAddress, toAddress, amountRaw, createdBy: userId });
      return NextResponse.json(result);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Consolidation creation failed' }, { status: 400 });
    }
  }

  if (action === 'confirm') {
    const { consolidationId, transactionHash } = body;
    if (!consolidationId || !HASH_PATTERN.test(transactionHash)) {
      return NextResponse.json({ error: 'Missing or invalid transaction hash' }, { status: 400 });
    }
    try {
      const result = await confirmConsolidation({ consolidationId, transactionHash, confirmedBy: userId });
      return NextResponse.json(result);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Consolidation confirmation failed' }, { status: 400 });
    }
  }

  if (action === 'fail') {
    const { consolidationId, reason } = body;
    if (!consolidationId || !reason) {
      return NextResponse.json({ error: 'Missing consolidation ID or reason' }, { status: 400 });
    }
    try {
      const result = await failConsolidation({ consolidationId, reason, failedBy: userId });
      return NextResponse.json(result);
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Consolidation failure recording failed' }, { status: 400 });
    }
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}
