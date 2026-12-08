type TelegramResult<T> = { ok: boolean; result?: T; description?: string };

export async function telegramCall<T>(method: string, payload: Record<string, unknown>): Promise<T> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('Telegram bot is not configured.');
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15_000), cache: 'no-store',
  });
  const body = await response.json() as TelegramResult<T>;
  if (!response.ok || !body.ok || body.result === undefined) throw new Error(body.description || 'Telegram could not complete the request.');
  return body.result;
}
