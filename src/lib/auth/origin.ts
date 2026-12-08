export function isTrustedSameOriginMutation(requestUrl: string, originHeader: string | null, configuredPublicUrl?: string) {
  if (!originHeader || originHeader === 'null') return false;
  try {
    const origin = new URL(originHeader);
    if (!['http:', 'https:'].includes(origin.protocol)) return false;
    const trustedUrls = [new URL(requestUrl), ...(configuredPublicUrl ? [new URL(configuredPublicUrl)] : [])];
    const loopbackHosts = new Set(['localhost', '127.0.0.1']);
    return trustedUrls.some((trusted) => trusted.origin === origin.origin || (
      // Next's local server normalizes 127.0.0.1 to localhost in middleware URLs.
      loopbackHosts.has(trusted.hostname) && loopbackHosts.has(origin.hostname) &&
      trusted.protocol === origin.protocol && trusted.port === origin.port
    ));
  } catch {
    return false;
  }
}
