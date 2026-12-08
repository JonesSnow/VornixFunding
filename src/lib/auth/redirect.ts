const administratorRoles = new Set(['ADMIN', 'SUPER_ADMIN']);

export function getSafeCallbackUrl(requested: string | null): string | null {
  if (!requested?.startsWith('/') || requested.startsWith('//') || requested.startsWith('/\\')) return null;
  return requested;
}

export function getSignInRedirectUrl(
  requestUrl: string,
  requestedPath: string,
  canonicalAppUrl?: string | null,
): string {
  let redirectBaseUrl = requestUrl;
  if (canonicalAppUrl?.trim()) {
    try {
      redirectBaseUrl = new URL(canonicalAppUrl).origin;
    } catch {
      // A malformed optional canonical URL should not break the sign-in redirect.
    }
  }

  const signInUrl = new URL('/public/login', redirectBaseUrl);
  const callbackUrl = getSafeCallbackUrl(requestedPath);
  if (callbackUrl) signInUrl.searchParams.set('callbackUrl', callbackUrl);
  return signInUrl.toString();
}

export function getSignInDestination(role: string | undefined, requested: string | null): string {
  const callbackUrl = getSafeCallbackUrl(requested);
  if (callbackUrl) {
    const path = callbackUrl.split(/[?#]/, 1)[0];
    const customerPage = /^\/(customer|trader)(\/|$)/.test(path);
    const adminPage = /^\/admin(\/|$)/.test(path);
    const supportPage = role === 'SUPPORT' && /^\/admin\/support(\/|$)/.test(path);
    if (customerPage && role === 'CUSTOMER') return callbackUrl;
    if (adminPage && (administratorRoles.has(role ?? '') || supportPage)) return callbackUrl;
    if (!customerPage && !adminPage) return callbackUrl;
  }
  if (role === 'SUPPORT') return '/admin/support';
  return role && administratorRoles.has(role) ? '/admin/dashboard' : '/customer/dashboard';
}
