export const NON_TRADING_MT5_DEAL_TYPES = [
  '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17',
  'BALANCE', 'BONUS', 'BUY_CANCELED', 'CHARGE', 'COMMISSION',
  'COMMISSION_AGENT_DAILY', 'COMMISSION_AGENT_MONTHLY', 'COMMISSION_DAILY', 'COMMISSION_MONTHLY',
  'CORRECTION', 'CREDIT', 'DIVIDEND', 'DIVIDEND_FRANKED', 'INTEREST', 'SELL_CANCELED', 'TAX',
] as const;

const nonTradingMt5DealTypes = new Set<string>(NON_TRADING_MT5_DEAL_TYPES);

export function isNonTradingMt5DealType(type: string): boolean {
  return nonTradingMt5DealTypes.has(type.trim().toUpperCase());
}

export function hasTradingActivity(deals: readonly { type: string }[]): boolean {
  return deals.some((deal) => !isNonTradingMt5DealType(deal.type));
}
