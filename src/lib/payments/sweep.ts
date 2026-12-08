/**
 * VORNIX secure manual fund-consolidation.
 *
 * Consolidates verified customer receipts from the configured receiving address into
 * the official VORNIX MetaMask treasury wallet.
 *
 * SECURITY PRINCIPLES:
 * - The monitoring worker NEVER holds spending keys.
 * - Consolidation is initiated by an administrator.
 * - The sweep transaction is signed externally (MetaMask, hardware wallet, etc.).
 * - The administrator provides the transaction hash after signing.
 * - Every consolidation is recorded immutably in the database.
 * - Sweeping only happens after funds are verified (COMPLETED status).
 * - No private keys exist in the worker, frontend, or ordinary backend.
 */

import { Prisma, PaymentStatus } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { UserRole } from '@/types';
import { queueCustomerEmail, deliverEmailOutboxMessage } from '@/lib/email/outbox';
import { networkConfig, PAYMENT_OPTIONS } from './network-config';
import { getDirectWalletAddress, verifyConsolidationTransfer } from './wallet-chain';

const ADDRESS_PATTERN = /^0x[0-9a-fA-F]{40}$/;
const HASH_PATTERN = /^0x[0-9a-fA-F]{64}$/;

type ConsolidationStatus = 'PENDING' | 'CONFIRMED' | 'FAILED';

type ConsolidationCandidate = {
  id: string;
  orderId: string;
  network: string;
  tokenContract: string | null;
  tokenDecimals: number;
  address: string;
  payAmount: string;
  payCurrency: string;
  amount: Prisma.Decimal;
  confirmedAt: Date | null;
};

/**
 * Lists confirmed payments eligible for consolidation, grouped by network.
 * Only payments with status COMPLETED and a confirmed onchainTransferId are eligible.
 */
export async function listConsolidationCandidates(): Promise<ConsolidationCandidate[]> {
  const prisma = getPrisma();
  if (!prisma) return [];
  const payments = await prisma.payment.findMany({
    where: {
      provider: 'DIRECT_WALLET',
      status: PaymentStatus.COMPLETED,
      onchainTransferId: { not: null },
    },
    select: {
      id: true, orderId: true, network: true, providerPayload: true,
      payAmount: true, payCurrency: true, amount: true, confirmedAt: true, address: true,
    },
    orderBy: { confirmedAt: 'asc' },
  });
  const candidates: ConsolidationCandidate[] = [];
  for (const payment of payments) {
    const payload = payment.providerPayload as Record<string, unknown> | null;
    const tokenContract = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (payload.tokenContract as string | null)
      : null;
    const tokenDecimals = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? (typeof payload.tokenDecimals === 'number' ? payload.tokenDecimals : 6)
      : 6;
    candidates.push({
      id: payment.id, orderId: payment.orderId, network: payment.network || 'unknown',
      tokenContract, tokenDecimals, address: payment.address || '',
      payAmount: payment.payAmount ? String(payment.payAmount) : '0', payCurrency: payment.payCurrency || 'unknown',
      amount: payment.amount, confirmedAt: payment.confirmedAt,
    });
  }
  return candidates;
}

/**
 * Creates a PENDING consolidation record for admin review and external signing.
 * Does NOT sign any transaction — spending keys are never in this code path.
 */
export async function createConsolidation(input: {
  network: string;
  chainId: number;
  tokenContract: string | null;
  tokenDecimals: number;
  fromAddress: string;
  toAddress: string;
  amountRaw: string;
  createdBy: string;
}): Promise<{ id: string; status: ConsolidationStatus }> {
  const prisma = getPrisma();
  if (!prisma) throw new Error('Database unavailable');
  if (!ADDRESS_PATTERN.test(input.fromAddress) || input.fromAddress.toLowerCase() === `0x${'0'.repeat(40)}`) {
    throw new Error('Invalid from address');
  }
  if (!ADDRESS_PATTERN.test(input.toAddress) || input.toAddress.toLowerCase() === `0x${'0'.repeat(40)}`) {
    throw new Error('Invalid to address');
  }
  const network = networkConfig(input.network);
  if (!network || network.chainId !== input.chainId) {
    throw new Error('Network chain ID mismatch');
  }
  const option = PAYMENT_OPTIONS.find((candidate) => candidate.network === input.network &&
    candidate.token.enabled && candidate.token.verified &&
    (candidate.token.contract ?? null)?.toLowerCase() === input.tokenContract?.toLowerCase() &&
    candidate.token.decimals === input.tokenDecimals);
  if (!option || !/^\d+$/.test(input.amountRaw) || BigInt(input.amountRaw) <= 0n) {
    throw new Error('Consolidation token or amount is not a supported payment asset');
  }
  const receivingAddress = getDirectWalletAddress();
  const treasuryAddress = getTreasuryAddress();
  if (!receivingAddress || input.fromAddress.toLowerCase() !== receivingAddress.toLowerCase()) {
    throw new Error('The source must match the configured VORNIX receiving address');
  }
  if (!treasuryAddress || input.toAddress.toLowerCase() !== treasuryAddress.toLowerCase()) {
    throw new Error('Set the public VORNIX treasury address before creating a consolidation');
  }
  if (receivingAddress.toLowerCase() === treasuryAddress.toLowerCase()) {
    throw new Error('The receiving wallet is already the treasury; a consolidation transfer is unnecessary');
  }
  const pending = await prisma.consolidation.findFirst({
    where: { status: 'PENDING', network: input.network, tokenContract: input.tokenContract,
      fromAddress: receivingAddress.toLowerCase(), toAddress: treasuryAddress.toLowerCase() },
    select: { id: true },
  });
  if (pending) throw new Error('A consolidation for this asset is already awaiting confirmation');
  const consolidation = await prisma.consolidation.create({
    data: {
      network: input.network,
      chainId: input.chainId,
      tokenContract: input.tokenContract,
      tokenDecimals: input.tokenDecimals,
      fromAddress: input.fromAddress.toLowerCase(),
      toAddress: input.toAddress.toLowerCase(),
      amountRaw: new Prisma.Decimal(input.amountRaw),
      status: 'PENDING',
      createdBy: input.createdBy,
    },
  });
  await prisma.auditLog.create({
    data: {
      actorType: 'ADMIN', action: 'CREATE_CONSOLIDATION', resource: 'Consolidation', resourceId: consolidation.id,
      details: { network: input.network, chainId: input.chainId, fromAddress: input.fromAddress, toAddress: input.toAddress, amountRaw: input.amountRaw },
    },
  });
  return { id: consolidation.id, status: 'PENDING' as ConsolidationStatus };
}

/**
 * Confirms a consolidation after the administrator has externally signed and broadcast
 * the sweep transaction. The administrator provides the transaction hash.
 * No signing happens in this code path.
 */
export async function confirmConsolidation(input: {
  consolidationId: string;
  transactionHash: string;
  confirmedBy: string;
}): Promise<{ id: string; status: ConsolidationStatus }> {
  const prisma = getPrisma();
  if (!prisma) throw new Error('Database unavailable');
  if (!HASH_PATTERN.test(input.transactionHash)) {
    throw new Error('Invalid transaction hash');
  }
  const pending = await prisma.consolidation.findUnique({ where: { id: input.consolidationId } });
  if (!pending || pending.status !== 'PENDING') throw new Error('Only a pending consolidation can be confirmed');
  const network = networkConfig(pending.network);
  if (!network || network.chainId !== pending.chainId) throw new Error('Consolidation network details are invalid');
  const verified = await verifyConsolidationTransfer({
    networkId: pending.network, tokenContract: pending.tokenContract,
    fromAddress: pending.fromAddress, toAddress: pending.toAddress,
    amountRaw: BigInt(pending.amountRaw.toString()), transactionHash: input.transactionHash,
  });
  const result = await prisma.$transaction(async (tx) => {
    const changed = await tx.consolidation.updateMany({
      where: { id: input.consolidationId, status: 'PENDING', transactionHash: null },
      data: { status: 'CONFIRMED', transactionHash: input.transactionHash.toLowerCase(),
        blockNumber: verified.blockNumber, blockExplorerUrl: `${network.explorer}/tx/${input.transactionHash.toLowerCase()}`, confirmedAt: new Date() },
    });
    if (changed.count !== 1) throw new Error('Consolidation was already updated');
    const consolidation = await tx.consolidation.findUnique({ where: { id: input.consolidationId } });
    if (!consolidation) throw new Error('Consolidation was not found after confirmation');
    await tx.auditLog.create({ data: {
      userId: input.confirmedBy, actorType: 'ADMIN', action: 'CONFIRM_CONSOLIDATION',
      resource: 'Consolidation', resourceId: consolidation.id,
      details: { transactionHash: input.transactionHash, network: consolidation.network,
        fromAddress: consolidation.fromAddress, toAddress: consolidation.toAddress,
        blockNumber: verified.blockNumber.toString(), blockHash: verified.blockHash },
    } });
    return consolidation;
  });
  const consolidation = result;
  // Notify administrators of confirmed consolidation
  const admins = await prisma.user.findMany({ where: { role: { in: [UserRole.SUPER_ADMIN, UserRole.ADMIN] }, emailVerified: { not: null } }, select: { email: true, name: true } });
  const emailIds: string[] = [];
  for (const admin of admins) {
    emailIds.push(await queueCustomerEmail(prisma, {
      to: admin.email, name: admin.name,
      eventKey: `consolidation:${consolidation.id}:confirmed:${admin.email.toLowerCase()}`,
      subject: 'VORNIX fund consolidation confirmed',
      title: 'Fund consolidation confirmed',
      paragraphs: [
        `A fund consolidation has been confirmed on-chain.`,
        `Network: ${consolidation.network}. From: ${consolidation.fromAddress}. To: ${consolidation.toAddress}.`,
        `Amount: ${consolidation.amountRaw.toString()}. Transaction: ${input.transactionHash}.`,
      ],
    }));
  }
  for (const emailId of emailIds) {
    try { await deliverEmailOutboxMessage(emailId); }
    catch { console.error('[VORNIX] Consolidation confirmation email deferred; outbox worker will retry.'); }
  }
  return { id: consolidation.id, status: 'CONFIRMED' as ConsolidationStatus };
}

/**
 * Marks a consolidation as FAILED (e.g., transaction reverted or rejected).
 */
export async function failConsolidation(input: {
  consolidationId: string;
  reason: string;
  failedBy: string;
}): Promise<{ id: string; status: ConsolidationStatus }> {
  const prisma = getPrisma();
  if (!prisma) throw new Error('Database unavailable');
  const changed = await prisma.consolidation.updateMany({
    where: { id: input.consolidationId, status: 'PENDING', transactionHash: null }, data: { status: 'FAILED' },
  });
  if (changed.count !== 1) throw new Error('Only a pending consolidation without a confirmed transaction can fail');
  const consolidation = await prisma.consolidation.findUnique({ where: { id: input.consolidationId }, select: { id: true, status: true, network: true } });
  if (!consolidation) throw new Error('Consolidation was not found');
  await prisma.auditLog.create({
    data: {
      userId: input.failedBy, actorType: 'ADMIN', action: 'FAIL_CONSOLIDATION', resource: 'Consolidation', resourceId: consolidation.id,
      details: { reason: input.reason, network: consolidation.network },
    },
  });
  return { id: consolidation.id, status: 'FAILED' as ConsolidationStatus };
}

/**
 * Lists all consolidations for admin review.
 */
export async function listConsolidations(limit = 50): Promise<Array<{
  id: string; network: string; chainId: number; tokenContract: string | null; tokenDecimals: number;
  fromAddress: string; toAddress: string; amountRaw: string; transactionHash: string | null;
  blockNumber: bigint | null; blockExplorerUrl: string | null; status: ConsolidationStatus;
  createdBy: string; createdAt: Date; confirmedAt: Date | null;
}>> {
  const prisma = getPrisma();
  if (!prisma) return [];
  const consolidations = await prisma.consolidation.findMany({
    orderBy: { createdAt: 'desc' },
    take: Math.min(100, Math.max(1, limit)),
  });
  return consolidations.map((c) => ({
    id: c.id, network: c.network, chainId: c.chainId, tokenContract: c.tokenContract,
    tokenDecimals: c.tokenDecimals, fromAddress: c.fromAddress, toAddress: c.toAddress,
    amountRaw: c.amountRaw.toString(), transactionHash: c.transactionHash,
    blockNumber: c.blockNumber, blockExplorerUrl: c.blockExplorerUrl, status: c.status,
    createdBy: c.createdBy, createdAt: c.createdAt, confirmedAt: c.confirmedAt,
  }));
}

/**
 * Returns the MetaMask treasury address from configuration.
 * This is a public address — not a secret.
 */
export function getTreasuryAddress(): string | null {
  const address = process.env.VORNIX_TREASURY_ADDRESS?.trim();
  return address && ADDRESS_PATTERN.test(address) && address.toLowerCase() !== `0x${'0'.repeat(40)}` ? address : null;
}
