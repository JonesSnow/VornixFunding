import { createHmac } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createNowPaymentsPayment, getNowPaymentsCurrencies, mapNowPaymentsStatus, verifyNowPaymentsSignature } from '@/lib/payments/nowpayments';

describe('NOWPayments payment verification', () => {
  it('maps only the provider finished state to completed payment', () => {
    expect(mapNowPaymentsStatus('finished')).toBe('COMPLETED');
    expect(mapNowPaymentsStatus('confirmed')).toBe('CONFIRMED');
    expect(mapNowPaymentsStatus('partially_paid')).toBe('UNDERPAID');
    expect(mapNowPaymentsStatus('expired')).toBe('EXPIRED');
    expect(mapNowPaymentsStatus('unknown-provider-state')).toBeNull();
  });

  it('accepts a correctly signed flat provider payload and rejects tampering', () => {
    const payload = { payment_status: 'finished', order_id: 'order-123', payment_id: 'payment-987', price_amount: 39, price_currency: 'usd' };
    const canonical = JSON.stringify(Object.fromEntries(Object.entries(payload).sort(([left], [right]) => left.localeCompare(right))));
    const signature = createHmac('sha512', 'test-webhook-secret').update(canonical).digest('hex');

    expect(verifyNowPaymentsSignature(payload, signature, 'test-webhook-secret')).toBe(true);
    expect(verifyNowPaymentsSignature({ ...payload, price_amount: 390 }, signature, 'test-webhook-secret')).toBe(false);
    expect(verifyNowPaymentsSignature(payload, undefined, 'test-webhook-secret')).toBe(false);
  });

  it('recursively sorts nested objects when verifying provider signatures', () => {
    const payload = {
      payment_status: 'finished',
      metadata: { zeta: 3, alpha: { gamma: 'value', beta: 2 } },
    };
    const canonical = JSON.stringify({
      metadata: { alpha: { beta: 2, gamma: 'value' }, zeta: 3 },
      payment_status: 'finished',
    });
    const signature = createHmac('sha512', 'test-webhook-secret').update(canonical).digest('hex');

    expect(verifyNowPaymentsSignature(payload, signature, 'test-webhook-secret')).toBe(true);
    expect(verifyNowPaymentsSignature({
      ...payload,
      metadata: { ...payload.metadata, alpha: { ...payload.metadata.alpha, beta: 9 } },
    }, signature, 'test-webhook-secret')).toBe(false);
  });

  it('lists only currencies available for the fixed-rate payment mode used by VORNIX', async () => {
    const previousKey = process.env.NOWPAYMENTS_API_KEY;
    const previousMode = process.env.NOWPAYMENTS_MODE;
    process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ currencies: ['BTC', 'usdttrc20', 'btc'] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    }));
    try {
      await expect(getNowPaymentsCurrencies(fetcher as typeof fetch)).resolves.toEqual(['btc', 'usdttrc20']);
      expect(fetcher).toHaveBeenCalledWith('https://api-sandbox.nowpayments.io/v1/currencies?fixed_rate=true', expect.objectContaining({ method: 'GET' }));
    } finally {
      if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
      else process.env.NOWPAYMENTS_API_KEY = previousKey;
      if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
      else process.env.NOWPAYMENTS_MODE = previousMode;
    }
  });

  it('creates a sandbox payment with exact USD amount and returns its one-time transfer instructions', async () => {
    const previousKey = process.env.NOWPAYMENTS_API_KEY;
    const previousMode = process.env.NOWPAYMENTS_MODE;
    process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    const fetcher = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const target = String(url);
      const result = target.includes('/estimate?') ? { estimated_amount: 0.0042 }
        : target.includes('/min-amount?') ? { min_amount: 0.0001 }
          : {
            payment_id: 'np-test-1', payment_status: 'waiting', pay_address: 'sandbox-address', pay_amount: 0.0042,
            pay_currency: 'btc', network: 'bitcoin', expiration_estimate_date: '2026-11-15T20:30:00.000Z',
          };
      return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
      const result = await createNowPaymentsPayment({
        orderId: 'order-test-1', description: 'VORNIX Foundation 5K', priceAmount: '39.00', priceCurrency: 'USD', payCurrency: 'BTC',
      }, fetcher as typeof fetch);

      expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual(expect.arrayContaining([
        'https://api-sandbox.nowpayments.io/v1/estimate?amount=39.00&currency_from=usd&currency_to=btc',
        'https://api-sandbox.nowpayments.io/v1/min-amount?currency_from=btc&fiat_equivalent=usd&is_fixed_rate=true&is_fee_paid_by_user=false',
        'https://api-sandbox.nowpayments.io/v1/payment',
      ]));
      const paymentCall = fetcher.mock.calls.find(([url]) => String(url).endsWith('/payment'));
      expect(paymentCall?.[1]).toMatchObject({ method: 'POST' });
      const requestBody = JSON.parse(String(paymentCall?.[1]?.body));
      expect(requestBody).toMatchObject({ price_amount: '39.00', price_currency: 'usd', pay_currency: 'btc', order_id: 'order-test-1', is_fixed_rate: true });
      expect(result).toMatchObject({ paymentId: 'np-test-1', payAddress: 'sandbox-address', payAmount: '0.0042', payCurrency: 'btc', network: 'bitcoin' });
    } finally {
      if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
      else process.env.NOWPAYMENTS_API_KEY = previousKey;
      if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
      else process.env.NOWPAYMENTS_MODE = previousMode;
    }
  });

  it('rejects payment instructions when the provider does not identify the payment network', async () => {
    const previousKey = process.env.NOWPAYMENTS_API_KEY;
    const previousMode = process.env.NOWPAYMENTS_MODE;
    process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      const result = target.includes('/estimate?') ? { estimated_amount: '0.0042' }
        : target.includes('/min-amount?') ? { min_amount: '0.0001' }
          : {
            payment_id: 'np-test-missing-network', payment_status: 'waiting', pay_address: 'sandbox-address',
            pay_amount: '0.0042', pay_currency: 'btc',
          };
      return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
      await expect(createNowPaymentsPayment({
        orderId: 'order-test-missing-network', description: 'VORNIX Foundation 5K', priceAmount: '39.00', priceCurrency: 'USD', payCurrency: 'BTC',
      }, fetcher as typeof fetch)).rejects.toThrow('incomplete payment instructions');
    } finally {
      if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
      else process.env.NOWPAYMENTS_API_KEY = previousKey;
      if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
      else process.env.NOWPAYMENTS_MODE = previousMode;
    }
  });

  it.each(['0', '-0.0001'])(
    'rejects a provider transfer amount that is not positive (%s)',
    async (payAmount) => {
      const previousKey = process.env.NOWPAYMENTS_API_KEY;
      const previousMode = process.env.NOWPAYMENTS_MODE;
      process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
      process.env.NOWPAYMENTS_MODE = 'sandbox';
      const fetcher = vi.fn(async (url: string | URL | Request) => {
        const target = String(url);
        const result = target.includes('/estimate?') ? { estimated_amount: '0.0042' }
          : target.includes('/min-amount?') ? { min_amount: '0.0001' }
            : {
              payment_id: 'np-test-invalid-amount', payment_status: 'waiting', pay_address: 'sandbox-address',
              pay_amount: payAmount, pay_currency: 'btc', network: 'bitcoin',
            };
        return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
      });
      try {
        await expect(createNowPaymentsPayment({
          orderId: 'order-test-invalid-amount', description: 'VORNIX Foundation 5K', priceAmount: '39.00', priceCurrency: 'USD', payCurrency: 'BTC',
        }, fetcher as typeof fetch)).rejects.toThrow('incomplete payment instructions');
      } finally {
        if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
        else process.env.NOWPAYMENTS_API_KEY = previousKey;
        if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
        else process.env.NOWPAYMENTS_MODE = previousMode;
      }
    },
  );

  it('refuses a payment when the live crypto estimate is below NOWPayments minimum', async () => {
    const previousKey = process.env.NOWPAYMENTS_API_KEY;
    const previousMode = process.env.NOWPAYMENTS_MODE;
    process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    const fetcher = vi.fn(async (url: string | URL | Request) => {
      const target = String(url);
      const result = target.includes('/estimate?') ? { estimated_amount: '0.00005' }
        : target.includes('/min-amount?') ? { min_amount: '0.0001' }
          : { payment_id: 'must-not-exist' };
      return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });
    try {
      await expect(createNowPaymentsPayment({
        orderId: 'order-test-2', description: 'VORNIX Foundation 5K', priceAmount: '7.00', priceCurrency: 'USD', payCurrency: 'BTC',
      }, fetcher as typeof fetch)).rejects.toMatchObject({
        code: 'BELOW_MINIMUM_PAYMENT_AMOUNT',
        message: expect.stringContaining('current minimum'),
      });
      expect(fetcher).not.toHaveBeenCalledWith('https://api-sandbox.nowpayments.io/v1/payment', expect.anything());
    } finally {
      if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
      else process.env.NOWPAYMENTS_API_KEY = previousKey;
      if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
      else process.env.NOWPAYMENTS_MODE = previousMode;
    }
  });

  it('fails closed when the provider returns no usable minimum or estimate', async () => {
    const previousKey = process.env.NOWPAYMENTS_API_KEY;
    const previousMode = process.env.NOWPAYMENTS_MODE;
    process.env.NOWPAYMENTS_API_KEY = 'sandbox-test-key';
    process.env.NOWPAYMENTS_MODE = 'sandbox';
    const fetcher = vi.fn(async (url: string | URL | Request) => new Response(JSON.stringify(
      String(url).includes('/estimate?') ? { estimated_amount: 0.01 } : {},
    ), { status: 200, headers: { 'Content-Type': 'application/json' } }));
    try {
      await expect(createNowPaymentsPayment({
        orderId: 'order-test-3', description: 'VORNIX Foundation 5K', priceAmount: '39.00', priceCurrency: 'USD', payCurrency: 'BTC',
      }, fetcher as typeof fetch)).rejects.toThrow('minimum could not be verified');
      expect(fetcher).not.toHaveBeenCalledWith('https://api-sandbox.nowpayments.io/v1/payment', expect.anything());
    } finally {
      if (previousKey === undefined) delete process.env.NOWPAYMENTS_API_KEY;
      else process.env.NOWPAYMENTS_API_KEY = previousKey;
      if (previousMode === undefined) delete process.env.NOWPAYMENTS_MODE;
      else process.env.NOWPAYMENTS_MODE = previousMode;
    }
  });
});
