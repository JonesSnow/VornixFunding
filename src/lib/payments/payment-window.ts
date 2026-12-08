export const DIRECT_WALLET_PAYMENT_WINDOW_MS = 2 * 60 * 60 * 1_000;

export function getDirectWalletPaymentExpiry(createdAt = new Date()): Date {
  return new Date(createdAt.getTime() + DIRECT_WALLET_PAYMENT_WINDOW_MS);
}
