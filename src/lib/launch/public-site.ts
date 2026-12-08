export function publicLaunchUrl(environment: NodeJS.ProcessEnv = process.env): URL | null {
  if (environment.VORNIX_PUBLIC_LAUNCH !== 'true' || !environment.NEXT_PUBLIC_APP_URL) return null;
  try {
    const url = new URL(environment.NEXT_PUBLIC_APP_URL);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    if (['localhost', '127.0.0.1'].includes(url.hostname) || url.hostname.endsWith('.vercel.app')) return null;
    return url;
  } catch {
    return null;
  }
}
