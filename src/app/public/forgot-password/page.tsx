'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ArrowRight, AlertCircle, CheckCircle2, LockKeyhole } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AuthShell } from '@/components/auth/AuthShell';

const steps = [
  { icon: LockKeyhole, title: 'Enter your email', text: 'We send a six-digit code.' },
  { icon: CheckCircle2, title: 'Verify the code', text: 'Codes expire after 10 minutes.' },
  { icon: ArrowRight, title: 'Set a new password', text: 'Sign in again with your new password.' },
];

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [requested, setRequested] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (completed) return;
    if (requested && password !== confirmation) {
      setError('The passwords do not match. Check both fields and try again.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch(requested ? '/api/auth/password-reset/confirm' : '/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(requested ? { email, code, password } : { email }),
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || 'Password recovery is temporarily unavailable.');
        return;
      }
      if (!requested) {
        setRequested(true);
        setNotice(result.message || 'If the address belongs to an account, a reset code has been sent.');
      } else {
        setCompleted(true);
        setNotice(result.message || 'Your password has been reset.');
      }
    } catch {
      setError('Password recovery is temporarily unavailable. Try again shortly.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Account security"
      title={<>Reset your password.</>}
      intro="We’ll send a one-time code to the email address on your VORNIX account. Codes expire after 10 minutes and can be used once."
      points={[
        'Enter the email address you registered with.',
        'Use the six-digit code and choose a new password.',
        'Sign in again with your new password to continue.',
      ]}
    >
      <section className="space-y-8">
        <div>
          <h2 className="font-display text-3xl font-semibold text-vornix-foreground tracking-tight">Account recovery</h2>
          <p className="mt-3 text-base text-vornix-text-secondary">Reset your password to regain access to your VORNIX profile.</p>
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

        <form method="post" className="mt-4 space-y-5" onSubmit={submit}>
          {notice && (
            <div role="status" className="flex items-start gap-3 rounded-lg border border-vornix-success/30 bg-vornix-success/10 p-4">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-vornix-success" aria-hidden="true" />
              <span className="text-sm leading-6 text-vornix-success">{notice}</span>
            </div>
          )}
          {error && (
            <div role="alert" className="flex items-start gap-3 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-4">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-vornix-error" aria-hidden="true" />
              <span className="text-sm leading-6 text-vornix-error">{error}</span>
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="recoveryEmail">Email address</Label>
            <Input id="recoveryEmail" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} required disabled={completed} />
          </div>
          {requested && !completed && (
            <>
              <div className="space-y-2">
                <Label htmlFor="recoveryCode">Six-digit email code</Label>
                <Input id="recoveryCode" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword">New password</Label>
                <Input id="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={password} onChange={(event) => setPassword(event.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmNewPassword">Confirm new password</Label>
                <Input id="confirmNewPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
              </div>
            </>
          )}
          {!completed && (
            <Button type="submit" disabled={submitting} className="min-h-12 w-full rounded-lg">
              {submitting ? 'Working…' : requested ? 'Reset password' : 'Send recovery code'}
              {!submitting && <ArrowRight className="h-4 w-4" aria-hidden="true" />}
            </Button>
          )}
        </form>

        {!completed && (
          <p className="mt-8 border-t border-vornix-border pt-6 text-sm text-vornix-text-secondary">
            Remembered your password?{' '}
            <Link href="/public/login" className="font-semibold text-vornix-accent underline-offset-4 hover:underline">Sign in</Link>
          </p>
        )}
      </section>
    </AuthShell>
  );
}
