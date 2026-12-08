'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, CheckCircle2, Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthShell } from '@/components/auth/AuthShell';
import { getSafeCallbackUrl } from '@/lib/auth/redirect';

const steps = [
  { icon: Mail, title: 'Enter your details', text: 'Name, email and a password of at least 8 characters.' },
  { icon: CheckCircle2, title: 'Verify your email', text: 'A six-digit code is sent to your address.' },
  { icon: ArrowRight, title: 'Continue to checkout', text: 'Sign in and return to your selected offer.' },
];

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [code, setCode] = useState('');
  const [awaitingVerification, setAwaitingVerification] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [callbackUrl, setCallbackUrl] = useState<string | null>(null);
  const [referralCode, setReferralCode] = useState('');
  const hasSelectedCheckout = callbackUrl?.startsWith('/customer/checkout?productId=') ?? false;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setCallbackUrl(getSafeCallbackUrl(params.get('callbackUrl')));
    setReferralCode(params.get('ref')?.trim().toUpperCase() ?? '');
  }, []);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!awaitingVerification && password !== confirmPassword) {
      setError('The passwords do not match. Check both fields and try again.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(awaitingVerification ? '/api/auth/verify-email' : '/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(awaitingVerification ? { email, code } : { name, email, password, referralCode: referralCode || undefined }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || 'Your account could not be created. Try again.');
        return;
      }
      if (!awaitingVerification) {
        setAwaitingVerification(true);
        setNotice('Check your inbox for a six-digit verification code. It expires in 10 minutes.');
      } else {
        const loginParams = new URLSearchParams({ registered: '1' });
        const requestedDestination = getSafeCallbackUrl(new URLSearchParams(window.location.search).get('callbackUrl'));
        if (requestedDestination) loginParams.set('callbackUrl', requestedDestination);
        router.replace(`/public/login?${loginParams.toString()}`);
        router.refresh();
      }
    } catch {
      setError('The registration service could not be reached. Try again shortly.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Create account"
      title={<>Create your VORNIX account.</>}
      intro="Verify your email once, then sign in with your password to continue to checkout for a published offer."
      points={[
        hasSelectedCheckout
          ? 'Return to your selected offer after verification and sign-in.'
          : 'Browse published offers after you create your profile.',
        'After payment, your dashboard shows the status of account assignment and activation.',
        'Know your objectives and risk limits before you begin.',
      ]}
    >
      <section className="space-y-8">
        <div>
          <h2 className="font-display text-3xl font-semibold text-vornix-foreground tracking-tight">Your details</h2>
          <p className="mt-3 text-base text-vornix-text-secondary">Use an email address you can access. We’ll send a verification code to confirm it.</p>
        </div>

        <ol className="mt-2 grid gap-3 sm:grid-cols-3 border-t border-vornix-border pt-6">
          {steps.map((step) => {
            const Icon = step.icon;
            return (
              <li key={step.title} className="vornix-card p-4 pt-6">
                <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-md border border-vornix-accent/30 bg-vornix-accent/10">
                  <Icon className="h-4 w-4 text-vornix-accent" />
                </span>
                <h3 className="mt-3 text-sm font-semibold text-vornix-foreground">{step.title}</h3>
                <p className="mt-1 text-xs leading-5 text-vornix-text-secondary">{step.text}</p>
              </li>
            );
          })}
        </ol>

        <form method="post" className="mt-4 space-y-5" onSubmit={handleSubmit}>
          {referralCode && <p className="border-l-2 border-vornix-accent bg-vornix-panel px-4 py-3 text-sm text-vornix-text-secondary">Referral link applied. Complete email verification to count as a verified signup.</p>}
          {error && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-vornix-error" aria-hidden="true" />
              <span className="text-sm leading-6 text-vornix-error">{error}</span>
            </div>
          )}
          {notice && (
            <div role="status" className="flex items-start gap-3 rounded-lg border border-vornix-success/30 bg-vornix-success/10 p-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-vornix-success" aria-hidden="true" />
              <span className="text-sm leading-6 text-vornix-success">{notice}</span>
            </div>
          )}
          {!awaitingVerification ? (
            <>
              <div className="space-y-2">
                <Label htmlFor="name">Full name</Label>
                <Input id="name" name="name" autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email">Email address</Label>
                <Input id="email" name="email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" name="password" type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} minLength={8} maxLength={72} required />
                <p className="text-xs text-vornix-text-tertiary">Use at least 8 characters.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword">Confirm password</Label>
                <Input id="confirmPassword" name="confirmPassword" type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={72} required />
              </div>
            </>
          ) : (
            <div className="space-y-2">
              <Label htmlFor="verificationCode">Six-digit email code</Label>
              <Input id="verificationCode" name="verificationCode" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required />
            </div>
          )}
          <Button type="submit" disabled={submitting} className="min-h-12 w-full rounded-lg">
            {submitting ? (awaitingVerification ? 'Verifying…' : 'Sending code…') : (awaitingVerification ? 'Verify email' : 'Create account')}
            {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
          </Button>
          {awaitingVerification && (
            <button type="button" className="w-full py-3 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline disabled:opacity-50 disabled:pointer-events-none" disabled={submitting} onClick={async () => {
              setSubmitting(true); setError('');
              try {
                const response = await fetch('/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, email, password, referralCode: referralCode || undefined }) });
                const result = await response.json();
                if (!response.ok) setError(result.error || 'A new code could not be sent.');
                else setNotice('A new verification code has been sent.');
              } catch { setError('Email verification is temporarily unavailable.'); }
              finally { setSubmitting(false); }
            }}>Send a new code</button>
          )}
        </form>

        <p className="mt-8 border-t border-vornix-border pt-6 text-sm text-vornix-text-secondary">
          Already registered?{' '}
          <Link href={callbackUrl ? `/public/login?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/public/login'} className="font-semibold text-vornix-accent underline-offset-4 hover:underline">Sign in</Link>
        </p>
      </section>
    </AuthShell>
  );
}
