import type { Metadata } from 'next';
import { getServerSession } from 'next-auth';
import { redirect } from 'next/navigation';
import { authOptions } from '@/lib/auth';
import { Eyebrow } from '@/components/design/editorial';

export const metadata: Metadata = { title: 'Profile · VORNIX' };

export default async function ProfilePage() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect('/public/login?callbackUrl=%2Fcustomer%2Fprofile');
  if (session.user.role && session.user.role !== 'CUSTOMER') redirect('/admin/dashboard');

  return <main className="mx-auto max-w-4xl space-y-8 py-5 sm:py-8">
    <header className="border-b border-vornix-border pb-7">
      <Eyebrow className="mb-3">Your account</Eyebrow>
      <h1 className="font-display text-4xl font-medium tracking-tight">Profile</h1>
      <p className="mt-2 text-sm text-vornix-text-secondary">Your VORNIX sign-in details.</p>
    </header>
    <section aria-label="Profile details" className="grid gap-6 border-b border-vornix-border pb-8 sm:grid-cols-2">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-vornix-text-tertiary">Name</p>
        <p className="mt-2 font-medium">{session.user.name || 'Name not provided'}</p>
      </div>
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-vornix-text-tertiary">Email</p>
        <p className="mt-2 break-all font-medium">{session.user.email || 'Email not available'}</p>
      </div>
    </section>
  </main>;
}
