"use client";

import { useState } from 'react';

interface OTPVerificationProps {
  email?: string;
  onSuccess: () => void;
}

export function OTPVerification({ email, onSuccess }: OTPVerificationProps) {
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>, index: number) => {
    const target = e.target as HTMLInputElement;
    const value = target.value.replace(/\D/g, '');
    const next = otp.slice(0, index) + value + otp.slice(index + 1);
    setOtp(next);
    if (value && index < 5) {
      const nextInput = target.nextElementSibling as HTMLInputElement | null;
      nextInput?.focus();
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    const target = e.target as HTMLInputElement;
    if (e.key === 'Backspace' && !target.value && index > 0) {
      (target.previousElementSibling as HTMLInputElement | null)?.focus();
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const res = await fetch('/api/v1/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ otp, email }),
      });
      const data = await res.json();

      if (data.success) {
        setVerified(true);
        onSuccess();
      } else {
        setError(data.error || 'Invalid OTP');
        setLoading(false);
      }
    } catch {
      setError('Verification failed');
      setLoading(false);
    }
  };

  if (verified) {
    return (
      <div className="text-center">
        <div className="flex items-center justify-center w-12 h-12 rounded-full bg-vornix-success mx-auto mb-4">
          <svg className="w-6 h-6 text-vornix-background" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <h3 className="text-lg font-semibold text-vornix-foreground mb-2">Verified!</h3>
        <p className="text-vornix-text-secondary">Your email has been verified successfully.</p>
      </div>
    );
  }

  return (
    <div className="text-center space-y-6">
      <h3 className="text-lg font-semibold text-vornix-foreground">Verify Your Email</h3>
      <p className="text-sm text-vornix-text-secondary">
        Enter the 6-digit code sent to {email ?? ''}
      </p>

      <form onSubmit={handleVerify} className="flex flex-col items-center gap-4">
        <div className="flex justify-center gap-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <input
              key={i}
              type="text"
              maxLength={1}
              value={otp[i] || ''}
              onChange={(e) => handleChange(e, i)}
              onKeyDown={(e) => handleKeyDown(e, i)}
              autoFocus={i === 0}
              className="w-10 h-12 rounded-md border border-vornix-border bg-vornix-surface-bg text-center text-lg font-medium text-vornix-foreground focus:outline-none focus:ring-2 focus:ring-vornix-accent disabled:opacity-50"
              disabled={loading}
            />
          ))}
        </div>

        {error && <p className="text-sm text-vornix-error">{error}</p>}

        <button
          type="submit"
          disabled={loading || otp.length < 6}
          className="w-full py-3 rounded-md border border-vornix-border bg-vornix-surface text-vornix-foreground hover:bg-vornix-surface-elevated disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? 'Verifying...' : 'Verify Code'}
        </button>
      </form>
    </div>
  );
}
