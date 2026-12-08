import { describe, expect, it } from 'vitest';
import { hasTradingActivity, isNonTradingMt5DealType } from '@/lib/monitoring/deal-classification';

describe('MT5 deal classification', () => {
  it.each(['0', '1', 'BUY', 'SELL', '18', 'unknown'])('treats %s as trading activity or unknown', (type) => {
    expect(isNonTradingMt5DealType(type)).toBe(false);
    expect(hasTradingActivity([{ type }])).toBe(true);
  });

  it.each(['2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14', '15', '16', '17', 'BALANCE', 'CREDIT', 'COMMISSION'])('allows known non-trading MT5 deal type %s', (type) => {
    expect(isNonTradingMt5DealType(type)).toBe(true);
    expect(hasTradingActivity([{ type }])).toBe(false);
  });

  it('does not hide a trade when balance operations are also present', () => {
    expect(hasTradingActivity([{ type: '2' }, { type: '1' }])).toBe(true);
  });
});
