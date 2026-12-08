import { createHmac, timingSafeEqual } from 'node:crypto';
import Decimal from 'decimal.js';
import { PaymentStatus } from '@/types';

const LIVE_API = 'https://api.nowpayments.io/v1';
const SANDBOX_API = 'https://api-sandbox.nowpayments.io/v1';
const REQUEST_TIMEOUT_MS = 10_000;

export type NowPaymentsMode = 'sandbox' | 'live';
export type NowPaymentsErrorCode = 'BELOW_MINIMUM_PAYMENT_AMOUNT';

export type NowPaymentsPayment = {
  paymentId: string;
  paymentStatus: string;
  payAddress: string;
  payAmount: string;
  payCurrency: string;
  network: string;
  payinExtraId: string | null;
  payinExtraIdName: string | null;
  expiresAt: Date | null;
};

export type NowPaymentsPaymentStatus = {
  paymentId: string;
  paymentStatus: string;
  orderId: string | null;
  priceAmount: string | null;
  priceCurrency: string | null;
  payAmount: string | null;
  actuallyPaid: string | null;
  payCurrency: string | null;
  network: string | null;
};

export class NowPaymentsError extends Error {
  constructor(message: string, readonly providerStatus?: number, readonly code?: NowPaymentsErrorCode) {
    super(message);
    this.name = 'NowPaymentsError';
  }
}

export function getNowPaymentsMode(): NowPaymentsMode {
  return process.env.NOWPAYMENTS_MODE?.trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
}

export function isNowPaymentsConfigured(): boolean {
  if (!process.env.NOWPAYMENTS_API_KEY?.trim()) return false;
  if (getNowPaymentsMode() === 'sandbox') return true;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  return Boolean(process.env.NOWPAYMENTS_WEBHOOK_SECRET?.trim() && appUrl?.startsWith('https://'));
}

function getProviderConfig() {
  const apiKey = process.env.NOWPAYMENTS_API_KEY?.trim();
  if (!apiKey) throw new NowPaymentsError('Crypto checkout is not configured. Add the NOWPayments API key in the local environment.');

  const mode = getNowPaymentsMode();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const webhookSecret = process.env.NOWPAYMENTS_WEBHOOK_SECRET?.trim();
  if (mode === 'live' && (!webhookSecret || !appUrl || !appUrl.startsWith('https://'))) {
    throw new NowPaymentsError('Live crypto checkout requires the webhook secret and a public HTTPS application URL.');
  }

  const callbackUrl = mode === 'live' && appUrl ? `${appUrl.replace(/\/$/, '')}/api/webhooks/nowpayments` : undefined;
  return { apiKey, mode, baseUrl: mode === 'live' ? LIVE_API : SANDBOX_API, callbackUrl };
}

function stringField(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return null;
}

async function requestProvider<T>(path: string, init?: RequestInit, fetcher: typeof fetch = fetch): Promise<T> {
  const config = getProviderConfig();
  let response: Response;
  try {
    response = await fetcher(`${config.baseUrl}${path}`, {
      ...init,
      cache: 'no-store',
      signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
        ...init?.headers,
      },
    });
  } catch {
    throw new NowPaymentsError('Crypto payment service could not be reached. Try again shortly.');
  }

  if (!response.ok) throw new NowPaymentsError('Crypto payment service rejected the request. Check the payment setup and try again.', response.status);
  try {
    return await response.json() as T;
  } catch {
    throw new NowPaymentsError('Crypto payment service returned an unreadable response.');
  }
}

export async function getNowPaymentsCurrencies(fetcher?: typeof fetch): Promise<string[]> {
  const response = await requestProvider<{ currencies?: unknown }>('/currencies?fixed_rate=true', { method: 'GET' }, fetcher);
  if (!Array.isArray(response.currencies)) throw new NowPaymentsError('Crypto payment service returned no currency list.');
  return [...new Set(response.currencies.flatMap((item) => typeof item === 'string' ? [item.toLowerCase()] : []))].sort();
}

async function verifyPaymentMinimum(input: {
  amount: Decimal;
  priceCurrency: string;
  payCurrency: string;
}, fetcher?: typeof fetch): Promise<void> {
  const priceCurrency = input.priceCurrency.toLowerCase();
  const payCurrency = input.payCurrency.toLowerCase();
  const estimateQuery = new URLSearchParams({
    amount: input.amount.toFixed(2),
    currency_from: priceCurrency,
    currency_to: payCurrency,
  });
  const minimumQuery = new URLSearchParams({
    currency_from: payCurrency,
    fiat_equivalent: priceCurrency,
    is_fixed_rate: 'true',
    is_fee_paid_by_user: 'false',
  });
  const [estimateResponse, minimumResponse] = await Promise.all([
    requestProvider<Record<string, unknown>>(`/estimate?${estimateQuery}`, { method: 'GET' }, fetcher),
    requestProvider<Record<string, unknown>>(`/min-amount?${minimumQuery}`, { method: 'GET' }, fetcher),
  ]);
  const estimatedAmount = stringField(estimateResponse.estimated_amount);
  const minimumAmount = stringField(minimumResponse.min_amount);
  let estimate: Decimal;
  let minimum: Decimal;
  try {
    if (!estimatedAmount || !minimumAmount) throw new Error('Missing provider quote.');
    estimate = new Decimal(estimatedAmount);
    minimum = new Decimal(minimumAmount);
  } catch {
    throw new NowPaymentsError('The payment provider minimum could not be verified. Please try another crypto currency or try again shortly.');
  }
  if (!estimate.isFinite() || estimate.lessThanOrEqualTo(0) || !minimum.isFinite() || minimum.lessThanOrEqualTo(0)) {
    throw new NowPaymentsError('The payment provider minimum could not be verified. Please try another crypto currency or try again shortly.');
  }
  if (estimate.lessThan(minimum)) {
    throw new NowPaymentsError(
      `This offer is below the current minimum for ${payCurrency.toUpperCase()} (${minimum.toString()} ${payCurrency.toUpperCase()}). Choose another crypto currency or offer.`,
      undefined,
      'BELOW_MINIMUM_PAYMENT_AMOUNT',
    );
  }
}

export async function createNowPaymentsPayment(input: {
  orderId: string;
  description: string;
  priceAmount: string;
  priceCurrency: string;
  payCurrency: string;
}, fetcher?: typeof fetch): Promise<NowPaymentsPayment> {
  const config = getProviderConfig();
  let priceAmount: Decimal;
  try { priceAmount = new Decimal(input.priceAmount); } catch { throw new NowPaymentsError('Order amount is not valid for crypto checkout.'); }
  if (!priceAmount.isFinite() || priceAmount.lessThanOrEqualTo(0) || priceAmount.decimalPlaces() > 2) throw new NowPaymentsError('Order amount is not valid for crypto checkout.');
  await verifyPaymentMinimum({ amount: priceAmount, priceCurrency: input.priceCurrency, payCurrency: input.payCurrency }, fetcher);
  const body = {
    price_amount: priceAmount.toFixed(2),
    price_currency: input.priceCurrency.toLowerCase(),
    pay_currency: input.payCurrency.toLowerCase(),
    order_id: input.orderId,
    order_description: input.description.slice(0, 180),
    is_fixed_rate: true,
    is_fee_paid_by_user: false,
    ...(config.callbackUrl ? { ipn_callback_url: config.callbackUrl } : {}),
  };
  const result = await requestProvider<Record<string, unknown>>('/payment', { method: 'POST', body: JSON.stringify(body) }, fetcher);
  const paymentId = stringField(result.payment_id);
  const paymentStatus = stringField(result.payment_status);
  const payAddress = stringField(result.pay_address);
  const payAmount = stringField(result.pay_amount);
  const payCurrency = stringField(result.pay_currency)?.toLowerCase() ?? input.payCurrency.toLowerCase();
  const network = stringField(result.network)?.toLowerCase();
  const expiresAtValue = stringField(result.expiration_estimate_date);
  const expiresAtDate = expiresAtValue ? new Date(expiresAtValue) : null;
  let validPayAmount = false;
  if (payAmount) {
    try {
      const parsedPayAmount = new Decimal(payAmount);
      validPayAmount = parsedPayAmount.isFinite() && parsedPayAmount.greaterThan(0);
    } catch {
      validPayAmount = false;
    }
  }
  if (!paymentId || !paymentStatus || !payAddress || !payAmount || !validPayAmount || !network || payCurrency !== input.payCurrency.toLowerCase()) {
    throw new NowPaymentsError('Crypto payment service returned incomplete payment instructions.');
  }

  return {
    paymentId,
    paymentStatus,
    payAddress,
    payAmount,
    payCurrency,
    network,
    payinExtraId: stringField(result.payin_extra_id),
    payinExtraIdName: stringField(result.payin_extra_id_name),
    expiresAt: expiresAtDate && Number.isFinite(expiresAtDate.getTime()) ? expiresAtDate : null,
  };
}

export async function getNowPaymentsPayment(paymentId: string, fetcher?: typeof fetch): Promise<NowPaymentsPaymentStatus> {
  const result = await requestProvider<Record<string, unknown>>(`/payment/${encodeURIComponent(paymentId)}`, { method: 'GET' }, fetcher);
  const resultPaymentId = stringField(result.payment_id);
  const paymentStatus = stringField(result.payment_status);
  if (!resultPaymentId || !paymentStatus) throw new NowPaymentsError('Crypto payment service returned an incomplete status.');
  return {
    paymentId: resultPaymentId,
    paymentStatus,
    orderId: stringField(result.order_id),
    priceAmount: stringField(result.price_amount),
    priceCurrency: stringField(result.price_currency)?.toLowerCase() ?? null,
    payAmount: stringField(result.pay_amount),
    actuallyPaid: stringField(result.actually_paid),
    payCurrency: stringField(result.pay_currency)?.toLowerCase() ?? null,
    network: stringField(result.network)?.toLowerCase() ?? null,
  };
}

export function mapNowPaymentsStatus(status: string): PaymentStatus | null {
  switch (status.trim().toLowerCase()) {
    case 'waiting':
    case 'confirming': return PaymentStatus.PENDING;
    case 'confirmed':
    case 'sending': return PaymentStatus.CONFIRMED;
    case 'partially_paid': return PaymentStatus.UNDERPAID;
    case 'finished': return PaymentStatus.COMPLETED;
    case 'overpaid': return PaymentStatus.OVERPAID;
    case 'expired': return PaymentStatus.EXPIRED;
    case 'failed': return PaymentStatus.FAILED;
    case 'refunded': return PaymentStatus.REFUNDED;
    default: return null;
  }
}

function sortPayloadRecursively(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortPayloadRecursively);
  if (value === null || typeof value !== 'object') return value;
  const record = value as Record<string, unknown>;
  return Object.fromEntries(
    Object.keys(record)
      .sort()
      .map((key) => [key, sortPayloadRecursively(record[key])]),
  );
}

function canonicalPayload(payload: Record<string, unknown>): string {
  return JSON.stringify(sortPayloadRecursively(payload));
}

export function verifyNowPaymentsSignature(payload: Record<string, unknown>, signature: string | null | undefined, secret: string): boolean {
  if (!signature || !secret.trim()) return false;
  const expected = createHmac('sha512', secret.trim()).update(canonicalPayload(payload)).digest();
  let received: Buffer;
  try {
    if (!/^[a-f\d]{128}$/i.test(signature)) return false;
    received = Buffer.from(signature, 'hex');
  } catch {
    return false;
  }
  return expected.length === received.length && timingSafeEqual(expected, received);
}
