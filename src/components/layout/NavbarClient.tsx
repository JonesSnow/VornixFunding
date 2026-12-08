/**
 * VORNIX public navigation
 * Premium editorial navigation with restrained styling
 */
'use client';

import * as React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { ArrowRight, Menu, X } from 'lucide-react';
import { Container } from './Container';

const navLinks = [
  { href: '/public/products', label: 'Programs' },
  { href: '/public/offers', label: 'Referral Program' },
  { href: '/how-it-works', label: 'How it works' },
  { href: '/public/trading-rules', label: 'Trading Rules' },
  { href: '/about', label: 'About' },
];

export function NavbarClient({ dashboardHref }: { dashboardHref: string | null }) {
  const [mobileOpen, setMobileOpen] = React.useState(false);
  React.useEffect(() => {
    if (!mobileOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  return (
    <header className="fixed top-0 z-50 w-full border-b border-vornix-border bg-vornix-bg">
      <Container>
        <div className="flex h-[4.75rem] items-center justify-between">
          <Link href="/" className="group inline-flex min-h-11 items-center" aria-label="VORNIX home">
            <Image src="/brand/vornix-logo.svg" alt="" width={180} height={37} priority className="h-auto w-[160px] sm:w-[180px]" />
          </Link>

          <nav className="hidden items-center gap-10 md:flex">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="text-sm font-medium text-vornix-text-secondary underline-offset-4 transition-colors hover:text-vornix-accent"
              >
                {link.label}
              </Link>
            ))}
          </nav>

          <div className="hidden items-center gap-4 md:flex">
            {dashboardHref ? (
              <Link
                href={dashboardHref}
                className="inline-flex min-h-10 items-center gap-2 rounded-md bg-vornix-accent px-4 text-sm font-semibold text-vornix-ink hover:bg-vornix-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent focus-visible:ring-offset-2 focus-visible:ring-offset-vornix-background"
              >
                {dashboardHref.startsWith('/admin') ? 'Admin workspace' : 'My dashboard'}
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            ) : (
              <>
                <Link
                  href="/public/login"
                  className="inline-flex min-h-10 items-center rounded-md px-3 text-sm font-medium text-vornix-text-secondary hover:bg-vornix-surface hover:text-vornix-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent"
                >
                  Log in
                </Link>
                <Link
                  href="/public/register"
                  className="inline-flex min-h-10 items-center gap-2 rounded-md bg-vornix-accent px-4 text-sm font-semibold text-vornix-ink hover:bg-vornix-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent focus-visible:ring-offset-2 focus-visible:ring-offset-vornix-background"
                >
                  Create profile <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </>
            )}
          </div>

          <button
            className="flex h-10 w-10 items-center justify-center rounded-md text-vornix-text-secondary transition-colors hover:bg-vornix-surface hover:text-vornix-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent md:hidden"
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label={mobileOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </Container>

      {mobileOpen && (
        <div className="border-t border-vornix-border bg-vornix-bg-secondary md:hidden">
          <Container>
            <nav className="flex flex-col gap-1 py-6">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-4 py-4 text-sm font-medium text-vornix-text-secondary transition-colors hover:bg-vornix-surface hover:text-vornix-foreground"
                  onClick={() => setMobileOpen(false)}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
            <div className="flex flex-col gap-3 border-t border-vornix-border py-6">
              {dashboardHref ? (
                <Link
                  href={dashboardHref}
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-11 items-center justify-between rounded-md bg-vornix-accent px-4 text-sm font-semibold text-vornix-ink"
                >
                  {dashboardHref.startsWith('/admin') ? 'Admin workspace' : 'My dashboard'}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <>
                  <Link
                    href="/public/login"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium text-vornix-text-secondary hover:bg-vornix-surface hover:text-vornix-foreground"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/public/register"
                    onClick={() => setMobileOpen(false)}
                    className="inline-flex min-h-11 items-center justify-between rounded-md bg-vornix-accent px-4 text-sm font-semibold text-vornix-ink hover:bg-vornix-accent-hover"
                  >
                    Create profile <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </Link>
                </>
              )}
            </div>
          </Container>
        </div>
      )}
    </header>
  );
}
