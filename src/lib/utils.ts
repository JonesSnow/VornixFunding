/**
 * VORNIX Utility Functions
 * Core utilities for calculations, formatting, and helpers
 */

import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// Combine classes utility (shadcn/ui style)
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

// Format currency
export function formatCurrency(
  amount: number,
  currency: string = 'USD',
  locale: string = 'en-US'
): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

// Daily loss floor calculation (opening equity formula)
export function calculateDailyLossFloor(
  openingEquity: number,
  startingBalance: number,
  dailyLossPercent: number
): number {
  return openingEquity - (startingBalance * (dailyLossPercent / 100));
}

// Trailing overall loss calculation
export function calculateTrailingOverallLoss(
  equityHistory: number[],
  startingBalance: number,
  overallLossPercent: number
): number {
  const peak = equityHistory.reduce((highest, equity) => Math.max(highest, equity), startingBalance);
  return peak - startingBalance * (overallLossPercent / 100);
}

// Check if profit target met
export function isProfitTargetMet(
  currentProfit: number,
  target: number
): boolean {
  return currentProfit >= target;
}

// Generate unique ID (for orders, evaluations, etc.)
export function generateId(prefix?: string): string {
  const timestamp = Date.now().toString(36);
  const random = Math.random().toString(36).substring(2, 8);
  const id = `${timestamp}-${random}`;
  return prefix ? `${prefix}-${id}` : id;
}

// Validate email format
export function isValidEmail(email: string): boolean {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
}

// Validate phone number format (optional)
export function isValidPhone(phone: string): boolean {
  const phoneRegex = /^\+?[\d\s\-\(\)]{10,}$/;
  return phoneRegex.test(phone);
}

// Calculate days since a date
export function daysSince(date: Date): number {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  return Math.floor(diff / (1000 * 60 * 60 * 24));
}

// Debounce function for search/input
export function debounce<TArgs extends unknown[], TResult>(
  func: (...args: TArgs) => TResult,
  wait: number
): (...args: TArgs) => void {
  let timeout: ReturnType<typeof setTimeout>;
  return (...args: TArgs) => {
    clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}
