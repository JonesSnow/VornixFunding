'use client';

import { useEffect, useRef, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export function watchDashboardRefresh(refresh: () => void) {
  let timer: ReturnType<typeof setInterval> | undefined;
  let leaving = false;
  const stop = () => clearInterval(timer);
  const tick = () => {
    if (!leaving && document.visibilityState === 'visible' && !document.querySelector('[aria-busy="true"], form :disabled:is(button, input[type="submit"])')) refresh();
  };
  const start = () => {
    stop();
    if (!leaving && document.visibilityState === 'visible') timer = setInterval(tick, 15_000);
  };
  const leave = () => { leaving = true; stop(); };
  const resume = () => { start(); tick(); };
  const restore = (event: PageTransitionEvent) => {
    if (event.persisted) { leaving = false; resume(); }
  };
  const click = (event: MouseEvent) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey || !(event.target instanceof Element)) return;
    const link = event.target.closest('a[href]');
    if (link instanceof HTMLAnchorElement && (!link.target || link.target === '_self') && !link.hasAttribute('download')) {
      const url = new URL(link.href);
      if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) leave();
    } else if (event.target.closest('button')?.textContent?.trim() === 'Sign out') {
      // The workspace sign-out button submits asynchronously before redirecting.
      leave();
    }
  };
  const submit = (event: SubmitEvent) => {
    const form = event.target;
    if (!event.defaultPrevented && form instanceof HTMLFormElement && (!form.target || form.target === '_self')) leave();
  };
  start();
  document.addEventListener('visibilitychange', resume);
  document.addEventListener('click', click);
  document.addEventListener('submit', submit);
  window.addEventListener('pagehide', leave);
  window.addEventListener('popstate', leave);
  window.addEventListener('pageshow', restore);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', resume);
    document.removeEventListener('click', click);
    document.removeEventListener('submit', submit);
    window.removeEventListener('pagehide', leave);
    window.removeEventListener('popstate', leave);
    window.removeEventListener('pageshow', restore);
  };
}

export function DashboardRefresh() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const inFlight = useRef(false);
  useEffect(() => { inFlight.current = pending; }, [pending]);
  useEffect(() => watchDashboardRefresh(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    startTransition(() => router.refresh());
  }), [router, startTransition]);
  return <p className="mt-2 text-xs text-vornix-text-secondary">Checks for updates every 15 seconds while this tab is visible.</p>;
}
