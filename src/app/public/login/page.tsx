'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react';
import { getSession, signIn } from 'next-auth/react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthShell } from '@/components/auth/AuthShell';
import { getSafeCallbackUrl, getSignInDestination } from '@/lib/auth/redirect';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [registered, setRegistered] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const searchParams = new URLSearchParams(window.location.search);
    setRegistered(searchParams.get('registered') === '1');
    setCallbackUrl(getSafeCallbackUrl(searchParams.get('callbackUrl')));
    setReady(true);
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSubmitting(true);
    const requestedDestination = getSafeCallbackUrl(new URLSearchParams(window.location.search).get('callbackUrl'));

    try {
      const result = await signIn('credentials', {
        redirect: false,
        email: email.trim().toLowerCase(),
        password,
        callbackUrl: requestedDestination ?? undefined,
      });

      if (!result?.ok || result.error) {
        setError('Those sign-in details did not match. Check your email and password and try again.');
        return;
      }
      const session = await getSession();
      const destination = getSignInDestination(session?.user?.role, requestedDestination);
      // Refreshing the old route immediately after replace can cancel sign-in navigation.
      window.location.assign(destination);
    } catch {
      setError('The sign-in service could not be reached. Try again shortly.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Sign in"
      title={<>Welcome back.</>}
      intro="Sign in to review your account and evaluation activity, or continue to checkout for a published offer."
      points={[
        'Your evaluation progress reflects verified trading activity.',
        'Continue exactly where you left off after signing in.',
        'See your account status, trading objectives and recorded results in one place.',
      ]}
    >
      <section className="space-y-8">
        <div>
          <h2 className="font-display text-3xl font-semibold text-vornix-foreground tracking-tight">Sign in</h2>
          <p className="mt-3 text-base text-vornix-text-secondary">Enter your credentials below to access your VORNIX profile.</p>
        </div>

        <form method="post" className="mt-4 space-y-5" onSubmit={handleSubmit}>
          {registered && !error && (
            <div role="status" className="flex items-start gap-3 rounded-lg border border-vornix-success/30 bg-vornix-success/10 p-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-vornix-success" aria-hidden="true" />
              <div>
                <p className="text-sm leading-6 text-vornix-success">Your account is ready.</p>
                <p className="text-xs leading-5 text-vornix-text-secondary">Sign in with the email and password you chose.</p>
              </div>
            </div>
          )}
          {error && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-vornix-error" aria-hidden="true" />
              <span className="text-sm leading-6 text-vornix-error">{error}</span>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="email">Email address</Label>
            <Input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={!ready} required />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input id="password" name="password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={!ready} required />
            <p className="text-xs leading-6 text-vornix-text-tertiary">
              Email verification is completed once at sign-up. Routine sign-in needs only your email and password.
            </p>
          </div>
          <Button type="submit" disabled={!ready || submitting} className="min-h-12 w-full rounded-lg">
            {submitting ? 'Signing in…' : 'Sign in'}
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
        </form>

        <div className="mt-8 border-t border-vornix-border pt-6 text-sm text-vornix-text-secondary">
          <p>
            Need an account?{' '}
            <Link href={callbackUrl ? `/public/register?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/public/register'} className="font-semibold text-vornix-accent underline-offset-4 hover:underline">Create one</Link>
          </p>
          <p><Link href="/public/forgot-password" className="font-semibold text-vornix-accent underline-offset-4 hover:underline">Forgot your password?</Link></p>
        </div>
      </section>
    </AuthShell>
  );
}
