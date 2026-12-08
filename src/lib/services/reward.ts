/**
 * VORNIX Reward Service
 * Phase 9: Rewards Management
 *
 * Reward calculations and requests
 */

import { ProductCategory } from '@/types';
import { getRulebookCatalogue } from '@/lib/products/rulebook';

// Reward shares per category (from VORNIX_FINANCIAL_MODEL.md)
export const REWARD_SHARES: Record<ProductCategory, number> = Object.fromEntries(
  Object.values(ProductCategory).map((category) => {
    const product = getRulebookCatalogue().find((item) => item.category === category);
    return [category, (product?.rewardShare ?? 80) / 100];
  }),
) as Record<ProductCategory, number>;

// Minimum reward request amount
export const MIN_REWARD_AMOUNT = 50;

// Request interval (14 days)
export const REQUEST_INTERVAL_DAYS = 14;

export interface RewardRequest {
  id: string;
  userId: string;
  evaluationId: string;
  amount: number;
  status: 'PENDING' | 'APPROVED' | 'PAID' | 'REJECTED' | 'CANCELLED';
  createdAt: Date;
  updatedAt: Date;
  approvedAt?: Date;
  paidAt?: Date;
  reviewerId?: string;
  rejectionReason?: string;
}

export interface RewardCalculation {
  profit: number;
  rewardShare: number;
  rewardAmount: number;
  eligible: boolean;
}

// Calculate reward amount based on profit and category
export function calculateReward(
  profit: number,
  category: ProductCategory,
  minimumRewardAmount: number = MIN_REWARD_AMOUNT,
): RewardCalculation {
  const share = REWARD_SHARES[category];
  const eligibleProfit = Number.isFinite(profit) ? profit : 0;
  const rewardAmount = Math.max(0, eligibleProfit * share);

  return {
    profit: eligibleProfit,
    rewardShare: share,
    rewardAmount,
    eligible: rewardAmount >= minimumRewardAmount,
  };
}

// Check if reward request interval has passed
export function canRequestReward(lastRequestDate: Date | null, now: Date = new Date()): boolean {
  if (!lastRequestDate) return true;
  if (Number.isNaN(lastRequestDate.getTime()) || Number.isNaN(now.getTime())) return false;
  const nextRequestDate = Date.UTC(
    lastRequestDate.getUTCFullYear(),
    lastRequestDate.getUTCMonth(),
    lastRequestDate.getUTCDate() + REQUEST_INTERVAL_DAYS,
  );
  return now.getTime() >= nextRequestDate;
}

// Format currency for display
export function formatRewardAmount(amount: number): string {
  return `$${amount.toFixed(2)}`;
}

// Get reward status label
export function getRewardStatusLabel(status: RewardRequest['status']): string {
  switch (status) {
    case 'PENDING': return 'Pending Review';
    case 'APPROVED': return 'Approved';
    case 'PAID': return 'Paid';
    case 'REJECTED': return 'Rejected';
    case 'CANCELLED': return 'Cancelled';
    default: return 'Unknown';
  }
}
