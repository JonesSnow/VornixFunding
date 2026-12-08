import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { getCustomerEvaluationActivity } from '@/lib/evaluations/customer-activity';
import { isMonitoringFresh } from '@/lib/monitoring/freshness';
import { getPrisma } from '@/lib/prisma';
import { getReturnOffer } from '@/lib/evaluations/return-offer';
import { ActivityTable } from '@/components/design/editorial';

export const dynamic = 'force-dynamic';

const dateTime = (time: Date) => new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(time) + ' UTC';
const label = (value: string) => value.toLowerCase().replaceAll('_', ' ');

export default async function EvaluationActivityPage({ params, searchParams }: {
  params: Promise<{ evaluationId: string }>;
  searchParams: Promise<{ allocation?: string | string[] }>;
}) {
  const { evaluationId } = await params;
  const { allocation: requestedAllocation } = await searchParams;
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) redirect(`/public/login?callbackUrl=${encodeURIComponent(`/customer/evaluations/${evaluationId}`)}`);
  if (session.user.role !== 'CUSTOMER') notFound();

  const prisma = getPrisma();
  let activity;
  try {
    if (!prisma) throw new Error('Database unavailable');
    activity = await getCustomerEvaluationActivity(prisma, session.user.id, evaluationId, typeof requestedAllocation === 'string' ? requestedAllocation : undefined);
  } catch {
    return <div role="status" className="mx-auto max-w-5xl py-12"><h1 className="font-display text-3xl">Evaluation activity is unavailable</h1><p className="mt-3 text-vornix-text-secondary">Refresh this page to try again.</p></div>;
  }
  if (!activity || (requestedAllocation && !activity.allocation)) notFound();

  const { evaluation, allocation, current, snapshot, positions, deals, realized, risk } = activity;
  const returnOffer = evaluation.status === 'FAILED'
    ? await getReturnOffer(prisma, session.user.id, evaluation.id, evaluation.product.id).catch(() => null)
    : null;
  const returnOfferLink = returnOffer?.existingOrder?.status === 'FULFILLED' && returnOffer.existingOrder.evaluation?.id
    ? `/customer/evaluations/${returnOffer.existingOrder.evaluation.id}`
    : returnOffer?.existingOrder
      ? `/customer/checkout?orderId=${encodeURIComponent(returnOffer.existingOrder.id)}`
      : `/customer/checkout?productId=${encodeURIComponent(evaluation.product.id)}&resetEvaluationId=${encodeURIComponent(evaluation.id)}`;
  const returnOfferLabel = returnOffer?.existingOrder?.status === 'FULFILLED' ? 'View your new evaluation'
    : returnOffer?.existingOrder?.status === 'PAID' ? 'View account preparation'
      : returnOffer?.existingOrder ? 'Continue existing checkout' : 'Start a fresh attempt';
  const currency = snapshot?.currency ?? evaluation.product.currency;
  const money = (amount: number | string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount));
  const stageName = (stage: string | null, phase: string) => phase === 'FUNDED' ? 'Direct-Funded phase' : evaluation.product.stages.find((item) => item.stage === stage)?.name ?? `Stage ${label(stage ?? 'unavailable')}`;
  const stage = evaluation.product.stages.find((item) => item.stage === evaluation.currentStage);
  const fresh = Boolean(current && evaluation.status === 'ACTIVE' && snapshot?.terminalConnected && allocation?.account.monitoringStatus === 'HEALTHY' && isMonitoringFresh(snapshot.timestamp));
  const riskResult = risk?.result;
  const floors = riskResult && typeof riskResult === 'object' && !Array.isArray(riskResult) ? riskResult : null;
  const headroom = (floor: unknown) => snapshot && typeof floor === 'number' && Number.isFinite(floor)
    ? money(Math.max(0, Number(snapshot.equity) - floor)) : 'Unavailable';
  const targetRemaining = current && snapshot && stage && evaluation.phase === 'EVALUATION' && evaluation.startDate
    ? money(Math.max(0, Number(evaluation.startingBalance) * (1 + Number(stage.target) / 100) - Number(snapshot.balance))) : 'Unavailable';

  return <div className="mx-auto max-w-6xl space-y-10 py-5 sm:py-8">
    <header className="border-b border-vornix-border pb-10">
      <div className="flex items-center gap-2">
        <Link href="/customer/evaluations" className="text-sm font-semibold text-vornix-accent hover:underline">← All evaluations</Link>
      </div>
      <h1 className="mt-4 font-display text-5xl font-medium tracking-tight">{evaluation.product.name}</h1>
      <p className="mt-3 capitalize text-vornix-text-secondary">{stageName(evaluation.currentStage, evaluation.phase)} · {label(evaluation.status)}</p>
    </header>

    {returnOffer && <section aria-label="Personal return offer" className="border-l-2 border-vornix-accent bg-vornix-surface rounded-lg px-8 py-8 sm:px-10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-accent">Your next attempt</p>
      <h2 className="mt-3 font-display text-3xl">A fresh {evaluation.product.name} evaluation</h2>
      <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">Your recorded result stays here. A new paid attempt uses a different verified trading account and starts from Stage 1.</p>
      <div className="mt-5 flex flex-wrap items-baseline gap-4"><strong className="font-display text-4xl">{money(returnOffer.amount.toString())}</strong><span className="text-sm text-vornix-text-tertiary line-through">{money(returnOffer.baseAmount.toString())}</span><span className="text-sm font-semibold text-vornix-accent">{returnOffer.percent}% off your original fee</span></div>
      <p className="mt-3 text-xs text-vornix-text-secondary">Available until {dateTime(returnOffer.expiresAt)}.</p>
      <Link href={returnOfferLink}
        className="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-vornix-accent px-6 text-sm font-semibold text-vornix-ink hover:bg-vornix-accent-hover transition-colors">
        {returnOfferLabel}
      </Link>
    </section>}

    <section aria-labelledby="timeline-heading" className="space-y-3">
      <h2 id="timeline-heading" className="font-display text-3xl font-medium">Evaluation timeline</h2>
      <ol className="divide-y divide-vornix-border border-y border-vornix-border text-sm">
        <li className="py-4">Evaluation created <span className="text-vornix-text-secondary">· {dateTime(evaluation.createdAt)}</span></li>
        {evaluation.allocations.map((item) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-4">
          <span>{stageName(item.stage, item.phase)} <span className="text-vornix-text-secondary">· Assigned {dateTime(item.assignedAt)}{item.releasedAt ? ` · Ended ${dateTime(item.releasedAt)}` : ''}</span></span>
          <Link href={`?allocation=${item.id}`} aria-current={item.id === allocation?.id ? 'true' : undefined} className="font-semibold text-vornix-accent hover:underline">{item.id === allocation?.id ? 'Viewing activity' : 'View activity'}</Link>
        </li>)}
        {evaluation.completionDate && <li className="py-4">Outcome recorded <span className="text-vornix-text-secondary">· {dateTime(evaluation.completionDate)}</span></li>}
      </ol>
    </section>

    <section aria-labelledby="activity-heading">
      <h2 id="activity-heading" className="font-display text-3xl font-medium">Trading activity{allocation ? ` · ${stageName(allocation.stage, allocation.phase)}` : ''}</h2>
      {current && allocation && <p className="mt-3 text-sm text-vornix-text-secondary">Account login ending in {allocation.account.login.slice(-4)}</p>}
      {!snapshot ? <p className="mt-4 text-sm text-vornix-text-secondary">{allocation ? 'Trading activity will appear here when available.' : 'Activity appears after your account is assigned.'}</p> : <>
        <p className="mt-3 text-sm text-vornix-text-secondary">{fresh ? 'Latest update' : 'Last available update'} · <time dateTime={snapshot.timestamp.toISOString()}>{dateTime(snapshot.timestamp)}</time></p>
        {(typeof floors?.dailyFloor === 'number' || typeof floors?.overallFloor === 'number') && <section aria-label="Loss limits" className="mt-5 border-l-2 border-vornix-accent bg-vornix-panel px-4 py-3 text-sm leading-6">
          <h3 className="font-semibold">Loss limits</h3>
          {typeof floors?.dailyFloor === 'number' && <p>Daily equity floor · {money(floors.dailyFloor)}</p>}
          {typeof floors?.overallFloor === 'number' && <p>Overall equity floor · {money(floors.overallFloor)}</p>}
        </section>}
        <dl className="mt-5 grid grid-cols-2 gap-px border border-vornix-border bg-vornix-border sm:grid-cols-4">
          {[
            ['Balance', money(snapshot.balance.toString())], ['Equity', money(snapshot.equity.toString())],
            ['Floating P/L', money(snapshot.profit.toString())], ['Closed trades P/L', realized === null ? 'Unavailable' : money(realized.toString())],
            ['Daily loss headroom', headroom(floors?.dailyFloor)], ['Overall loss headroom', headroom(floors?.overallFloor)],
            ['Profit target remaining', targetRemaining], ['Qualifying days', current && stage && evaluation.phase === 'EVALUATION' && evaluation.startDate ? `${evaluation.qualifyingDays} / ${stage.tradingDays}` : 'Unavailable'],
          ].map(([name, value]) => <div key={name} className="bg-vornix-surface rounded-lg p-5"><dt className="text-xs text-vornix-text-tertiary">{name}</dt><dd className="mt-2 font-display text-lg font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
      </>}
    </section>

    {snapshot && current && <section aria-labelledby="positions-heading">
      <h2 id="positions-heading" className="font-display text-3xl font-medium">Open positions</h2>
      {positions.length ? <ActivityTable headings={['Symbol', 'Side', 'Lots', 'Open price', 'Stop loss', 'Profit', 'Swap']} rows={positions.map((position) => ({
        id: position.id, values: [position.symbol, label(position.side), position.volume.toString(), position.openPrice.toString(), position.stopLoss?.toString() ?? '—', money(position.profit.toString()), money(position.swap.toString())],
      }))} /> : <p className="mt-4 text-sm text-vornix-text-secondary">No open positions were recorded in the latest report.</p>}
    </section>}
    {snapshot && <section aria-labelledby="deals-heading">
      <h2 id="deals-heading" className="font-display text-3xl font-medium">Recent trades</h2>
      {deals.length ? <ActivityTable headings={['Time', 'Symbol', 'Type', 'Entry', 'Lots', 'Net P/L']} rows={deals.map((deal) => ({
        id: deal.id,
        values: [dateTime(deal.occurredAt), deal.symbol || '—', ({ '0': 'Buy', '1': 'Sell', '7': 'Commission', '8': 'Commission', '9': 'Commission', '10': 'Commission', '11': 'Commission' } as Record<string, string>)[deal.type] ?? label(deal.type),
          ({ '0': 'Entry', '1': 'Exit', '2': 'Reversal', '3': 'Close by' } as Record<string, string>)[deal.entry] ?? label(deal.entry), deal.volume.toString(), money(deal.profit.plus(deal.commission).plus(deal.swap).toString())],
      }))} /> : <p className="mt-4 text-sm text-vornix-text-secondary">No trading deals were recorded during this assignment.</p>}
    </section>}
    <section aria-labelledby="findings-heading">
      <h2 id="findings-heading" className="font-display text-3xl font-medium">Rule warnings and findings</h2>
      {evaluation.violations.length ? <ul className="mt-4 divide-y divide-vornix-border border-y border-vornix-border text-sm">{evaluation.violations.map((item) => <li key={item.id} className="py-4"><span className="capitalize">{label(item.type)} · {label(item.severity)}</span><span className="text-vornix-text-secondary"> · {item.resolved ? 'Resolved' : 'Recorded'} · {dateTime(item.detectedAt)}</span></li>)}</ul> : <p className="mt-4 text-sm text-vornix-text-secondary">No rule findings have been recorded.</p>}
    </section>
  </div>;
}
