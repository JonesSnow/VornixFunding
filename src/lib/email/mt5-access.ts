export const mt5AccessInstructions = 'Your account email contains the MT5 login, server and master password. Use those details in MetaTrader 5 and keep the message private. Contact VORNIX Support if the assignment email is missing.';

export function mt5AccessAction(evaluationId: string, active: boolean) {
  const origin = process.env.NEXT_PUBLIC_APP_URL || process.env.NEXTAUTH_URL;
  if (!origin) return undefined;
  try {
    const base = new URL(origin);
    const loopback = ['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname);
    if (base.username || base.password || (base.protocol !== 'https:' && !(loopback && base.protocol === 'http:'))) return undefined;
    const url = new URL('/customer/account', base.origin);
    url.searchParams.set('evaluation', evaluationId);
    return { label: active ? 'View my account status' : 'View my assigned account', url: url.href };
  } catch {
    return undefined;
  }
}
