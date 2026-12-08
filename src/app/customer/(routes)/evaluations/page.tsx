import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { ArrowUpRight, Database, TrendingUp } from 'lucide-react';
import { authOptions } from '@/lib/auth';
import { getPrisma } from '@/lib/prisma';
import { currentAccountSelection, currentEvaluationAccount } from '@/lib/evaluations/current-account';
import { AccountSizeLabel } from '@/types';
import { returnOfferAmount } from '@/lib/evaluations/return-offer';
import { Eyebrow } from '@/components/design/editorial';
import { customerEvaluationStatusLabel, isCustomerEvaluationClosed } from '@/lib/evaluations/customer-status';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const money = (value: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency, maximumFractionDigits: 2 }).format(value);

export default async function EvaluationsPage() {
  const session = await getServerSession(authOptions) as { user?: { id?: string; role?: string } } | null;
  if (!session?.user?.id) redirect('/public/login?callbackUrl=%2Fcustomer%2Fevaluations');
  if (session.user.role && session.user.role !== 'CUSTOMER') redirect('/admin/dashboard');
  const customerId = session.user.id;
  const prisma = getPrisma();
  if (!prisma) return <section className="mx-auto max-w-4xl border-y border-vornix-border py-12" role="status"><Database className="h-5 w-5 text-vornix-error" aria-hidden="true" /><h1 className="mt-4 font-display text-3xl">Evaluations are unavailable.</h1><p className="mt-2 text-vornix-text-secondary">Please try again shortly.</p></section>;

  let evaluations;
  try {
    evaluations = await prisma.evaluation.findMany({
      where: { customerId: session.user.id },
      include: {
        product: { include: { stages: { orderBy: { stage: 'asc' } } } },
        ...currentAccountSelection,
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  } catch {
    return <section className="mx-auto max-w-4xl border-y border-vornix-border py-12" role="status"><h1 className="font-display text-3xl">Evaluation history could not be loaded.</h1><p className="mt-2 text-vornix-text-secondary">Refresh this page to try again.</p></section>;
  }

  return <div className="mx-auto max-w-5xl space-y-10 py-5 sm:py-8">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <Eyebrow className="mb-4">Trader workspace</Eyebrow>
        <h1 className="font-display text-4xl font-medium tracking-[-0.035em] sm:text-5xl">Evaluations</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Your programmes, stages and progress.</p>
      </div>
      <Link href="/public/products" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border border-vornix-accent px-6 text-sm font-semibold text-vornix-accent hover:bg-vornix-accent hover:text-vornix-ink transition-colors">
        View programs <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </header>

    {evaluations.length === 0 ? <section className="border-y border-vornix-border py-12"><h2 className="font-display text-2xl">No evaluations yet.</h2><p className="mt-3 max-w-xl leading-7 text-vornix-text-secondary">Choose a programme to get started.</p><Link href="/public/products" className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">Browse programmes <ArrowUpRight className="h-4 w-4" aria-hidden="true" /></Link></section> : <section aria-label="Evaluation history" className="divide-y divide-vornix-border border-y border-vornix-border">
      {evaluations.map((evaluation) => {
        const funded = evaluation.phase === 'FUNDED';
        const closed = isCustomerEvaluationClosed(evaluation.status);
        const stage = funded ? undefined : evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
        const { snapshot } = currentEvaluationAccount(evaluation, customerId);
        const equity = snapshot ? Number(snapshot.equity) : null;
        const profit = snapshot ? Number(snapshot.balance) - Number(evaluation.startingBalance) : null;
        const target = stage ? Number(evaluation.startingBalance) * Number(stage.target) / 100 : null;
        const progress = profit !== null && target && target > 0 ? Math.max(0, Math.min(100, profit / target * 100)) : null;
        const returnOffer = evaluation.status === 'FAILED' && evaluation.returnOfferPercent !== null && evaluation.returnOfferBaseAmount &&
          evaluation.returnOfferExpiresAt && evaluation.returnOfferExpiresAt > new Date()
          ? { percent: evaluation.returnOfferPercent, amount: returnOfferAmount(evaluation.returnOfferBaseAmount, evaluation.returnOfferPercent) }
          : null;
        return <article key={evaluation.id} className="grid gap-6 py-7 md:grid-cols-[1fr_1.1fr_0.9fr] md:items-center">
          <div>
            <p className="text-[10px] text-vornix-accent">{evaluation.product.category} · {AccountSizeLabel[evaluation.product.size]}</p>
            <h2 className="mt-1 font-semibold">{evaluation.product.name}</h2>
            <p className="mt-1 text-sm text-vornix-text-secondary">{funded ? 'Direct-Funded phase' : stage?.name ?? `Stage ${evaluation.currentStage}`} · {customerEvaluationStatusLabel(evaluation.status).toLowerCase()}</p>
            <Link href={`/customer/evaluations/${evaluation.id}`} className="mt-4 inline-block text-sm font-semibold text-vornix-accent hover:underline">View evaluation activity</Link>
            {returnOffer && <p className="mt-2 text-sm"><Link href={`/customer/evaluations/${evaluation.id}`} className="font-semibold text-vornix-accent hover:underline">Fresh attempt · {returnOffer.percent}% off · {money(Number(returnOffer.amount), evaluation.product.currency)}</Link></p>}
          </div>
          <div className="space-y-1 text-sm">
            {stage && <p><span className="text-vornix-text-tertiary">Stage target: </span>{money(target!, evaluation.product.currency)}</p>}
            {profit === null ? <p className="text-vornix-text-tertiary">{closed ? 'View activity for your final result.' : 'Progress appears when trading begins.'}</p> : <>
              <p><span className="text-vornix-text-tertiary">Equity: </span>{money(equity!, evaluation.product.currency)}</p>
              <p className="flex items-center gap-1"><TrendingUp className="h-3.5 w-3.5 text-vornix-accent" aria-hidden="true" /><span className="text-vornix-text-tertiary">Change from start: </span>{money(profit, evaluation.product.currency)}</p>
            </>}
          </div>
          {progress !== null && <div><div className="flex justify-between text-xs text-vornix-text-secondary"><span>Stage target progress</span><span>{Math.round(progress)}%</span></div><div className="mt-2 h-1.5 bg-vornix-border"><div className="h-full bg-vornix-accent" style={{ width: `${progress}%` }} /></div></div>}
        </article>;
      })}
    </section>}
  </div>;
}
