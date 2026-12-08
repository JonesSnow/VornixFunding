'use client';

import { signOut } from 'next-auth/react';
import { LogOut } from 'lucide-react';

export function SignOutButton() {
  return (
    <button
      type="button"
      onClick={() => void signOut({ callbackUrl: '/public/login' })}
      className="inline-flex items-center gap-2 rounded-md border border-vornix-border px-3 py-2 text-sm font-medium text-vornix-text-secondary transition-colors hover:bg-vornix-surface hover:text-vornix-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent"
    >
      <LogOut className="h-4 w-4" aria-hidden="true" />
      <span>Sign out</span>
    </button>
  );
}
