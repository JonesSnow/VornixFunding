import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getServerSession } from 'next-auth';
import { AlertCircle, Database, ShieldCheck } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getPrisma } from '@/lib/prisma';
import type { Prisma } from '@prisma/client';
import { AccountSizeLabel } from '@/types';
import { MT5Credentials } from '@/components/customer/MT5Credentials';
import { customerEvaluationStatusLabel, isCustomerEvaluationClosed } from '@/lib/evaluations/customer-status';
import { Eyebrow } from '@/components/design/editorial';

export const dynamic = 'force-dynamic';

const accountFields = {
  customerId: true, broker: true, server: true, status: true,
} satisfies Prisma.MT5AccountSelect;

type CustomerEvaluation = Prisma.EvaluationGetPayload<{
  include: {
    product: { include: { stages: true } };
    account: { select: typeof accountFields };
  };
}>;

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ evaluation?: string | string[] }> }) {
  const { evaluation } = await searchParams;
  const selected = typeof evaluation === 'string' && evaluation.length <= 80 ? evaluation : undefined;
  const session = await getServerSession(authOptions) as { user?: { id?: string; name?: string | null; email?: string | null; role?: string } } | null;
  if (!session?.user?.id) {
    const path = selected ? '/customer/account?evaluation=' + encodeURIComponent(selected) : '/customer/account';
    redirect('/public/login?callbackUrl=' + encodeURIComponent(path));
  }
  if (session.user.role && session.user.role !== 'CUSTOMER') redirect('/admin/dashboard');

  const prisma = getPrisma();
  if (!prisma) {
    return <section className="mx-auto max-w-4xl border-y border-vornix-border py-12" role="status">
      <Database className="h-5 w-5 text-vornix-error" aria-hidden="true" />
      <h1 className="mt-4 font-display text-3xl">Account details are unavailable.</h1>
      <p className="mt-2 max-w-xl leading-7 text-vornix-text-secondary">Please try again shortly.</p>
    </section>;
  }

  let records: CustomerEvaluation[] = [];
  let databaseAvailable = true;
  try {
    records = await prisma.evaluation.findMany({
      where: { customerId: session.user.id, ...(selected ? { id: selected } : {}) },
      include: {
        product: { include: { stages: true } },
        account: { select: accountFields },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  } catch {
    databaseAvailable = false;
  }

  return <div className="mx-auto max-w-5xl space-y-10 py-5 sm:py-8">
    <header className="border-b border-vornix-border pb-10">
      <Eyebrow className="mb-4">Trading access</Eyebrow>
      <h1 className="font-display text-5xl font-medium tracking-tight">Trading account</h1>
      <p className="mt-4 max-w-2xl leading-8 text-vornix-text-secondary">Account access for your evaluations.</p>
    </header>

    {!databaseAvailable ? <p className="border-y border-vornix-border py-10 text-vornix-error" role="status">Your account records could not be loaded. Refresh the page to try again.</p> : <>
      <section aria-labelledby="accounts-heading">
        <div className="mb-7 flex items-end justify-between gap-4 border-b border-vornix-border pb-5">
          <div><h2 id="accounts-heading" className="font-display text-3xl font-medium">Trading account access</h2><p className="mt-2 text-sm text-vornix-text-secondary">We email your login details when your account is assigned.</p></div>
          <ShieldCheck className="mb-1 h-5 w-5 shrink-0 text-vornix-accent" aria-hidden="true" />
        </div>
        {selected && <Link className="mb-4 inline-block text-sm text-vornix-accent underline" href="/customer/account">View all my accounts</Link>}
        {records.length === 0 ? <div className="py-10 text-vornix-text-secondary">{selected ? 'This evaluation is unavailable under the signed-in profile. Sign in with the email that received the assignment.' : 'No evaluation accounts are linked to your profile.'}</div> : <div className="divide-y divide-vornix-border border-y border-vornix-border">
          {records.map((evaluation) => {
            const closed = isCustomerEvaluationClosed(evaluation.status);
            const account = !closed && evaluation.account?.customerId === session.user?.id ? evaluation.account : null;
            const stage = evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
            const active = evaluation.status === 'ACTIVE' && account?.status === 'ASSIGNED';
            return <article key={evaluation.id} className="grid gap-7 py-8 md:grid-cols-[1fr_1fr_auto] md:items-start">
              <div>
                <p className="text-[10px] text-vornix-accent">{evaluation.product.category} · {AccountSizeLabel[evaluation.product.size]}</p>
                <h3 className="mt-1 font-semibold">{evaluation.product.name}</h3>
                <p className="mt-1 text-sm text-vornix-text-secondary">{stage?.name ?? `Stage ${evaluation.currentStage}`} · {customerEvaluationStatusLabel(evaluation.status)}</p>
              </div>
              {closed ? <div className="space-y-2 text-sm"><p>{evaluation.status === 'SUSPENDED' ? 'This evaluation is paused while the account is reviewed.' : 'This assignment has ended.'}</p><Link className="text-vornix-accent underline" href={'/customer/evaluations/' + evaluation.id}>View the trading record</Link></div> : <div className="space-y-2 text-sm">
                <p><span className="text-vornix-text-tertiary">Broker and server: </span>{account ? `${account.broker} · ${account.server}` : 'Account being prepared'}</p>
              </div>}
              <div className="md:justify-self-end">
                {active ? <MT5Credentials evaluationId={evaluation.id} /> : <span className="inline-flex items-center gap-2 text-xs text-vornix-text-tertiary"><AlertCircle className="h-4 w-4" aria-hidden="true" />{evaluation.status === 'PENDING' ? 'Trading credentials are sent by email after assignment' : evaluation.status === 'SUSPENDED' ? 'Trading access paused pending review' : evaluation.status === 'ACTIVE' ? 'Awaiting an assigned account' : 'Trading access ended'}</span>}
              </div>
            </article>;
          })}
        </div>}
      </section>

    </>}
  </div>;
}
