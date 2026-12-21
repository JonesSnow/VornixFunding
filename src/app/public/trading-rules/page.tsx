import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { getProducts } from '@/lib/products/management';
import { buildCatalogueFramework } from '@/lib/products/public-framework';
import { isMockModeEnabled } from '@/lib/prisma';
import { ProductCategory } from '@/types';
import { PageHeader } from '@/components/design/editorial';

export const metadata: Metadata = {
  title: 'Prop Trading Rules and Risk Limits',
  description: 'Read VORNIX Funding trading rules, including profit targets, daily and overall loss limits, trading conduct and qualifying days.',
  alternates: { canonical: '/public/trading-rules' },
};

export const dynamic = 'force-dynamic';

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function values(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function numeric(value: unknown, fallback = '—'): string {
  return typeof value === 'number' ? String(value) : fallback;
}

export default async function TradingRulesPage() {
  let products: Awaited<ReturnType<typeof getProducts>> = [];
  if (!isMockModeEnabled()) {
    try {
      products = await getProducts();
    } catch {
      products = [];
    }
  }
  const programs = buildCatalogueFramework(products);
  const terms = record(programs[0]?.accounts[0]?.terms);
  const dailyCalculation = record(terms?.dailyLossCalculation);
  const newRules = dailyCalculation?.method === 'OPENING_EQUITY_FIXED_ALLOWANCE';
  const permissions = record(terms?.tradingPermissions);
  const evaluationRisk = record(programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts[0]?.terms?.risk);
  const directRisk = record(programs.find((program) => program.id === ProductCategory.DIRECT_FUNDED)?.accounts[0]?.terms?.risk);
  const standardPayout = record(programs.find((program) => program.id === ProductCategory.BEGINNER)?.accounts[0]?.terms?.payout);
  const directPayout = record(programs.find((program) => program.id === ProductCategory.DIRECT_FUNDED)?.accounts[0]?.terms?.payout);
  const riskInputs = values(terms?.riskCalculationInputs);
  const prohibitedActivities = values(permissions?.prohibitedActivities);
  const allAccounts = programs.flatMap((program) => program.accounts.map((account) => ({ program: program.name, ...account })));

  return (
    <Container>
      <section className="py-24 sm:py-32">
        <PageHeader
          eyebrow={`VORNIX rulebook · ${typeof terms?.version === 'string' ? terms.version : 'current'}`}
          title="Know the rule before you place the trade."
          intro="Start with your programme's numbers. Then use the explanations and examples to see how a decision is made."
          rule={false}
        />

        <nav className="mt-10 flex flex-wrap gap-2 border-y border-vornix-border py-4 text-sm" aria-label="Jump to a rulebook section">
          {[
            ['programme-rules', 'Programme limits'], ['loss-limits', 'Loss and exposure'],
            ['rewards', 'Reward terms'], ['trading-conditions', 'Trading conduct'],
            ['progression', 'Passing a stage'], ['markets', 'Markets and leverage'], ['operations', 'Account and fees'],
          ].map(([id, label]) => <a key={id} href={`#${id}`} className="inline-flex min-h-11 items-center border border-vornix-border px-3 font-semibold text-vornix-text-secondary hover:border-vornix-accent hover:text-vornix-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent">{label}</a>)}
        </nav>

        <div className="mt-8 grid gap-5 border-l-2 border-vornix-accent bg-vornix-bg-secondary p-6 text-sm leading-7 sm:grid-cols-[0.45fr_1fr] sm:gap-10 sm:p-8">
          <h2 className="font-display text-2xl text-vornix-foreground">Read this first</h2>
          <div className="space-y-3 text-vornix-text-secondary">
            <p><strong className="text-vornix-foreground">Account size is the starting simulated balance, not the fee.</strong> A $10K account starts at $10,000 in the trading environment; its programme fee is listed separately below. The displayed balance cannot be withdrawn.</p>
            <p>Your order keeps the rules published with that account. Review the account terms for the current trading model. Rewards and transfers are not active.</p>
          </div>
        </div>

        {/* Programme rules table */}
        <section id="programme-rules" className="scroll-mt-28" aria-labelledby="programme-rules-title">
        <div className="mt-16 max-w-3xl"><h2 id="programme-rules-title" className="font-display text-3xl">Find your programme</h2><p className="mt-3 text-sm leading-7 text-vornix-text-secondary">Read across the size you plan to buy. Targets are shown in stage order; a slash separates stages, not alternative targets.</p></div>
        <div className="mt-8 space-y-3 sm:hidden" aria-label="Programme rules and account fees">
          {programs.map((program) => {
            const first = program.accounts[0];
            const payout = record(record(first?.terms)?.payout);
            return (
              <section key={program.id} className="rounded-lg border border-vornix-border bg-vornix-surface p-6" aria-label={`${program.name} rules`}>
                <div className="flex items-start justify-between gap-4">
                  <h3 className="font-display text-xl font-semibold">{program.name}</h3>
                  <span className="text-xs tabular text-vornix-accent">{first?.rewardShare}% share</span>
                </div>
                <dl className="mt-5 grid grid-cols-2 gap-5 border-y border-vornix-border py-4 text-xs">
                  <div>
                    <dt className="text-vornix-text-tertiary">Target by stage</dt>
                    <dd className="mt-1 font-semibold text-vornix-foreground">{first?.stages.length ? first.stages.map((stage) => `${stage.target}%`).join(' / ') : 'None'}</dd>
                  </div>
                  <div>
                    <dt className="text-vornix-text-tertiary">Minimum days</dt>
                    <dd className="mt-1 font-semibold text-vornix-foreground">{first?.stages.length ? `${first.stages[0].tradingDays} per stage` : `${numeric(payout?.minimumTradingDaysBeforeFirstPayout)} before review`}</dd>
                  </div>
                  <div>
                    <dt className="text-vornix-text-tertiary">Daily loss</dt>
                    <dd className="mt-1 font-semibold tabular text-vornix-foreground">{first?.dailyLoss}%</dd>
                  </div>
                  <div>
                    <dt className="text-vornix-text-tertiary">Overall loss</dt>
                    <dd className="mt-1 font-semibold tabular text-vornix-foreground">{first?.overallLoss}% {first?.stages[0]?.overallLossType.toLowerCase() ?? String(record(first?.terms)?.overallLossType ?? 'STATIC').toLowerCase()}</dd>
                  </div>
                </dl>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  {program.accounts.map((account) => (
                    <Link key={account.id} href={`/public/products?productId=${encodeURIComponent(account.id)}`} className="flex min-h-11 items-center justify-between gap-2 rounded-lg border border-vornix-border px-3 text-xs font-semibold hover:border-vornix-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent">
                      <span>{account.size}</span>
                      <span className="tabular text-vornix-accent">${account.fee.toFixed(0)}</span>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })}
        </div>

        <div className="mt-8 hidden overflow-hidden rounded-lg border border-vornix-border sm:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <caption className="sr-only">Finalized rules for each VORNIX account size</caption>
          <thead className="bg-vornix-panel text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">
                <tr>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Program</th>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Account</th>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Targets</th>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Daily loss</th>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Overall loss</th>
                  <th scope="col" className="px-6 py-4 font-medium text-vornix-foreground">Minimum days</th>
                  <th scope="col" className="px-6 py-4 text-right font-medium text-vornix-foreground">Fee</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-vornix-border text-sm">
                {allAccounts.map((account) => (
                  <tr key={account.id} className="transition-colors hover:bg-white/[0.02]">
                    <th scope="row" className="px-6 py-5 font-semibold text-vornix-foreground">{account.program}</th>
                    <td className="px-6 py-5 tabular text-vornix-foreground">
                      <Link href={`/public/products?productId=${encodeURIComponent(account.id)}`} className="font-semibold underline-offset-4 hover:text-vornix-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent">{account.size}</Link>
                    </td>
                    <td className="px-6 py-5 text-vornix-text-secondary">{account.stages.length ? account.stages.map((stage) => `${stage.target}%`).join(' / ') : 'No evaluation target'}</td>
                    <td className="px-6 py-5 tabular text-vornix-text-secondary">{account.dailyLoss}%</td>
                    <td className="px-6 py-5 tabular text-vornix-text-secondary">{account.overallLoss}% {account.stages[0]?.overallLossType.toLowerCase() ?? String(record(account.terms)?.overallLossType ?? 'STATIC').toLowerCase()}</td>
                    <td className="px-6 py-5 tabular text-vornix-text-secondary">{account.stages.length ? account.stages.map((stage) => stage.tradingDays).join(' / ') : `${numeric(record(record(account.terms)?.payout)?.minimumTradingDaysBeforeFirstPayout)} before review`}</td>
                    <td className="px-6 py-5 text-right font-semibold tabular text-vornix-accent">${account.fee.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        </section>

        {/* Loss limits */}
        <section id="loss-limits" className="mt-20 scroll-mt-28 border-y border-vornix-border py-12" aria-labelledby="loss-method-title">
          <div className="grid gap-8 py-4 sm:grid-cols-[0.55fr_1fr] sm:gap-14">
            <div>
              <h2 id="loss-method-title" className="font-display text-3xl font-medium">How loss limits work</h2>
            </div>
            <div className="space-y-5 text-sm leading-7 text-vornix-text-secondary">
              {newRules ? (
                <>
                  <div><h3 className="font-semibold text-vornix-foreground">Daily loss</h3><p className="mt-2">The daily floor equals verified opening equity minus the original account size times the published daily percentage. The opening equity is the first verified report between 00:00 and 00:30 UTC; on activation day it is the first verified post-activation report. The window resets at 00:00 UTC. Current equity includes open and closed P&amp;L, commissions and swaps. Equity at or below the floor is a breach.</p><p className="mt-3 border-l-2 border-vornix-accent pl-4"><strong className="text-vornix-foreground">Example</strong> · A $10,000 Beginner account opens the day at $12,000. Its 5% allowance is $500, so equity at $11,500 or lower breaches the daily rule.</p></div>
                  <div className="border-t border-vornix-border pt-5"><h3 className="font-semibold text-vornix-foreground">Overall loss: static or trailing</h3><p className="mt-2">Beginner and Pro keep a fixed 10% floor below the original account size. Expert and Direct-Funded use an 8% allowance below the highest verified equity. A trailing floor can rise when equity makes a new peak; it never falls after a loss.</p><p className="mt-3 border-l-2 border-vornix-accent pl-4"><strong className="text-vornix-foreground">Example</strong> · On $10,000, a static 10% floor stays at $9,000. With an 8% trailing rule and a $12,000 verified peak, the floor is $11,200.</p></div>
                  <div className="border-t border-vornix-border pt-5"><h3 className="font-semibold text-vornix-foreground">When an opening report is missing</h3><p className="mt-2">The daily decision waits for reliable data; a monitoring gap is not a breach. Independently verified overall and position-risk limits still apply. Saved MT5 reports show the observed state at each check, not every price between checks.</p></div>
                </>
              ) : (
                <>
                  <p>Daily loss uses start-of-day balance and current equity, including floating and closed losses, commissions and swaps. The limit resets at 00:00 UTC.</p>
                  <p>Overall loss is static and based on the original account balance. This earlier rulebook warns after 30 calendar days of inactivity.</p>
                </>
              )}
              <p>Open-position risk uses {riskInputs.join(', ').toLowerCase()}. Margin use is not the same as potential trading loss. An unmeasurable exposure is flagged for review; it is not guessed into a breach.</p>
            </div>
          </div>

          <div className="grid gap-8 border-t border-vornix-border py-12 sm:grid-cols-[0.55fr_1fr] sm:gap-14">
            <div>
              <h2 className="font-display text-3xl font-medium">Exposure caps</h2>
            </div>
            <dl className="grid gap-5 text-sm leading-6 sm:grid-cols-2">
              <div>
                <dt className="font-semibold">Evaluations</dt>
                <dd className="mt-1 text-vornix-text-secondary">Maximum {numeric(evaluationRisk?.maximumRiskPerTradePercent)}% risk per trade and {numeric(evaluationRisk?.maximumCombinedOpenRiskPercent)}% combined open risk.</dd>
              </div>
              <div>
                <dt className="font-semibold">Direct-Funded</dt>
                <dd className="mt-1 text-vornix-text-secondary">Maximum {numeric(directRisk?.maximumRiskPerTradePercent)}% risk per trade and {numeric(directRisk?.maximumCombinedOpenRiskPercent)}% combined open risk.</dd>
              </div>
              <div className="border-t border-vornix-border pt-5 sm:col-span-2">
                <dt className="font-semibold">What those percentages mean</dt>
                <dd className="mt-2 text-vornix-text-secondary">On a $10,000 Beginner account, the 2% single-position cap is $200 and the 4% combined cap is $400. VORNIX estimates possible loss from stop distance, size and contract details, not from used margin. A position without a stop-loss is not automatically banned, but unknown exposure is sent for review rather than treated as a safe zero. There is no separate lot-size cap.</dd>
              </div>
            </dl>
          </div>

        </section>

        <section id="rewards" className="mt-20 scroll-mt-28 border-y border-vornix-border py-12" aria-labelledby="rewards-title">
          <div className="grid gap-8 sm:grid-cols-[0.55fr_1fr] sm:gap-14">
            <div>
              <h2 id="rewards-title" className="font-display text-3xl font-medium">Reward terms</h2>
            </div>
            <div className="space-y-5 text-sm leading-7 text-vornix-text-secondary">
              <p>Listed evaluation programme shares: Beginner {programs[0]?.accounts[0]?.rewardShare}%, Pro {programs[1]?.accounts[0]?.rewardShare}%, Expert {programs[2]?.accounts[0]?.rewardShare}%. Terms list {numeric(standardPayout?.firstPayoutAfterCalendarDays)} calendar days before the first reward review, then every {numeric(standardPayout?.intervalCalendarDays)} days; minimum ${numeric(standardPayout?.minimumAmount)}.</p>
              <p>Direct-Funded lists {numeric(directPayout?.firstPayoutAfterCalendarDays)} calendar days and {numeric(directPayout?.minimumTradingDaysBeforeFirstPayout)} qualifying days before the first review, then every {numeric(directPayout?.intervalCalendarDays)} days; minimum ${numeric(directPayout?.minimumAmount)}. The listed share is {programs[3]?.accounts[0]?.rewardShare}%. Its largest profitable day must be no more than {numeric(directPayout?.bestDayConsistencyLimitPercent)}% of total net profit. Exceeding this delays eligibility; it does not close the account.</p>
              <p>Before any payout, the account must be active, trading data reconciled, payout details verified, the calculation auditable, and there must be no unresolved hard breach. Identity verification is required before the first payout.</p>
              <p>Reward calculation, approval and transfer are not active in this release. The schedule describes future eligibility terms, not an offer of live capital or a promise of cash payment.</p>
            </div>
          </div>
        </section>

        {/* Trading permissions */}
        <section id="trading-conditions" className="mt-20 scroll-mt-28 border-t border-vornix-border pt-12" aria-labelledby="trading-conditions-title">
          <div className="grid gap-8 lg:grid-cols-[0.42fr_1fr] lg:gap-16">
            <div><h2 id="trading-conditions-title" className="font-display text-3xl font-medium">How you may trade</h2><p className="mt-4 max-w-sm text-sm leading-7 text-vornix-text-secondary">The method matters as well as the result. These permissions still sit inside every numeric risk limit.</p></div>
            <div className="divide-y divide-vornix-border border-y border-vornix-border text-sm leading-7">
              <article className="py-6"><h3 className="font-semibold text-vornix-foreground">Manual trading, news and holding</h3><p className="mt-2 text-vornix-text-secondary">{newRules ? 'Manual scalping, day and swing trading, news trading, overnight and weekend positions, and opposite positions within the same account are allowed.' : 'This earlier version allows news trading, overnight and weekend holding, EAs, scalping, day and swing trading, same-account hedging, grid and martingale within risk limits.'} There is no hidden news blackout or automatic Friday closure.</p><p className="mt-3 border-l-2 border-vornix-accent pl-4 text-vornix-text-secondary"><strong className="text-vornix-foreground">Example</strong> · A manual trade opened before a scheduled news release may stay open afterward, provided the account remains within its loss and exposure limits.</p></article>
              <article className="py-6"><h3 className="font-semibold text-vornix-foreground">No automatic stop-loss or lot-size rule</h3><p className="mt-2 text-vornix-text-secondary">A trade without a stop-loss is not prohibited merely for missing the order. It still counts toward drawdown and may require a risk review when maximum loss cannot be measured. There is no separate lot-size cap; position risk remains capped.</p></article>
            </div>
          </div>

          <div className="mt-14 grid gap-8 border-t border-vornix-border pt-12 lg:grid-cols-[0.42fr_1fr] lg:gap-16">
            <div><h3 className="font-display text-3xl">Methods you cannot use</h3><p className="mt-4 max-w-sm text-sm leading-7 text-vornix-text-secondary">These restrictions apply to the new rulebook. A suspected method needs evidence and an administrator review.</p></div>
            <div className="divide-y divide-vornix-border border-y border-vornix-border text-sm leading-7">
              {newRules ? <>
                <article className="py-5"><h4 className="font-semibold">Expert Advisors and automated execution</h4><p className="mt-1 text-vornix-text-secondary">Software must not open, close or manage trades for you. For example, an MT5 Expert Advisor submitting orders while you are away is prohibited.</p></article>
                <article className="py-5"><h4 className="font-semibold">VPS trading</h4><p className="mt-1 text-vornix-text-secondary">Do not run the trading terminal on a virtual private server to trade the account. For example, leaving an MT5 terminal active on a rented remote server is prohibited.</p></article>
                <article className="py-5"><h4 className="font-semibold">Grid and copy trading</h4><p className="mt-1 text-vornix-text-secondary">Do not place a grid of linked orders at price intervals or mirror orders between accounts. Copying is prohibited even when you own both accounts.</p></article>
                <article className="py-5"><h4 className="font-semibold">Martingale depends on the programme</h4><p className="mt-1 text-vornix-text-secondary">Beginner and Pro prohibit increasing trade size after a loss to recover it. Expert and Direct-Funded permit manual martingale only while every position and drawdown limit remains satisfied.</p></article>
              </> : <p className="py-6 text-vornix-text-secondary">Earlier purchases retain the strategy permissions saved with their account. Read that account&apos;s recorded rulebook before trading.</p>}
            </div>
          </div>

          <div className="mt-14 grid gap-8 border-t border-vornix-border pt-12 lg:grid-cols-[0.42fr_1fr] lg:gap-16">
            <div><h3 className="font-display text-3xl">Fair use and account ownership</h3></div>
            <div className="text-sm leading-7 text-vornix-text-secondary">
              <p>Manipulating a feed, tick or execution; exploiting stale prices or technical failures; latency arbitrage; unauthorized high-frequency exploitation; coordinated hedging across accounts; identity fraud; account sharing; third-party management; and bypassing account restrictions are prohibited.</p>
              <p className="mt-3 border-l-2 border-vornix-accent pl-4"><strong className="text-vornix-foreground">Example</strong> · Deliberately opening trades against a known frozen quote or giving another person your MT5 login is prohibited. Holding two opposite trades within one account is permitted; coordinating opposite positions across different accounts is not.</p>
              <details className="mt-6 border-y border-vornix-border py-4"><summary className="cursor-pointer font-semibold text-vornix-foreground">Read the full prohibited-activity list</summary><ul className="mt-4 list-disc space-y-2 pl-6">{prohibitedActivities.map((activity) => <li key={activity}>{activity}</li>)}</ul></details>
              <p className="mt-5">Ordinary MT5 reports alone cannot prove EA, VPS, grid, martingale or copy trading. A trading pattern by itself cannot automatically fail an account for these methods. A conduct decision requires documented evidence and a review record.</p>
            </div>
          </div>
        </section>

        {/* Passing an evaluation */}
        <section id="progression" className="mt-20 scroll-mt-28 border-t border-vornix-border pt-12" aria-labelledby="progression-title">
          <div className="grid gap-8 lg:grid-cols-[0.42fr_1fr] lg:gap-16">
            <div>
              <h2 id="progression-title" className="font-display text-3xl font-medium">Passing an evaluation</h2>
              <p className="mt-4 max-w-sm text-sm leading-7 text-vornix-text-secondary">Targets and days are separate conditions. Meeting a profit target early does not immediately advance the stage.</p>
            </div>
            <dl className="divide-y divide-vornix-border border-y border-vornix-border text-sm leading-7">
              <div className="py-6">
                <dt className="font-semibold text-vornix-foreground">Targets by programme</dt>
                <dd className="mt-2 text-vornix-text-secondary">Beginner: 5%, 4%, 3% over three stages. Pro: 8%, 5% over two. Expert: 10% over one. Direct-Funded has no evaluation target. Targets are measured within the current stage; passing it queues a different verified account of the same size.</dd>
              </div>
              <div className="py-6">
                <dt className="font-semibold text-vornix-foreground">A target alone is not a pass</dt>
                <dd className="mt-2 text-vornix-text-secondary">A verified stage pass also needs the minimum qualifying days, the best-day consistency check and no unresolved hard breach. For example, reaching a 5% target on the first day does not pass a Beginner stage when three qualifying days are required.</dd>
              </div>
              <div className="py-6">
                <dt className="font-semibold text-vornix-foreground">What makes one trading day</dt>
                <dd className="mt-2 text-vornix-text-secondary">{newRules ? 'A completed valid trade held for at least 60 seconds must close on that UTC date. Ten qualifying closes on one date still count as one day. A 45-second manual scalp is allowed, but does not count as a qualifying day. Beginner, Pro and Expert need three qualifying days per evaluation stage; Direct-Funded needs five before its first reward review.' : 'At least one valid trade must open or close on the UTC date. Multiple trades on one date still count once. Beginner and Pro need three days per stage, Expert five, and Direct-Funded ten before its first reward review.'}</dd>
              </div>
              <div className="py-6">
                <dt className="font-semibold text-vornix-foreground">Best-day consistency</dt>
                <dd className="mt-2 text-vornix-text-secondary">{newRules ? 'For each evaluation stage, the largest profitable UTC day may contribute at most 30% of the total net profit. If total net profit is $1,000, the best day may contribute at most $300. A $400 best day delays a pass until more net profit is earned; it is not an automatic failure. Since the best of three profitable days must account for at least one third of their combined profit, the 30% cap normally requires at least four profitable days even though the separate qualifying-day minimum is three. Direct-Funded has the same 30% test for reward eligibility.' : 'Direct-Funded applies a 30% best-day limit to reward eligibility. Exceeding it delays eligibility rather than closing the account.'}</dd>
              </div>
              <div className="py-6">
                <dt className="font-semibold text-vornix-foreground">Inactivity and time</dt>
                <dd className="mt-2 text-vornix-text-secondary">{newRules ? 'After 30 UTC calendar days without a qualifying trade, an active account fails and both trader and administrator are notified. A shorter trade that does not qualify does not reset that clock. For example, a last qualifying day on 1 November reaches the limit on 1 December UTC. There is no maximum evaluation duration.' : 'The earlier rulebook warns at 30 UTC calendar days without trading. There is no maximum evaluation duration.'}</dd>
              </div>
            </dl>
          </div>
        </section>

        {/* Markets and leverage */}
        <section id="markets" className="mt-20 scroll-mt-28 border-t border-vornix-border pt-12" aria-labelledby="leverage-title">
          <div className="grid gap-8 lg:grid-cols-[0.42fr_1fr] lg:gap-16">
            <div>
              <h2 id="leverage-title" className="font-display text-3xl font-medium">Markets and leverage</h2>
            </div>
            <div className="space-y-5 text-sm leading-7 text-vornix-text-secondary">
              <p>Published maximums for Beginner, Pro and Expert: Forex 1:100, metals 1:50, indices and energies 1:20, crypto 1:2. For Direct-Funded: Forex 1:50, metals 1:25, indices and energies 1:10, crypto 1:2.</p>
              <p>Leverage describes the amount of market exposure available for a given margin deposit; it does not replace the separate percentage limit on possible position loss. For example, a 1:100 Forex setting does not permit risking 100% of a $10,000 account on one trade.</p>
              <p>The MT5 broker may configure a higher account-level leverage. VORNIX does not currently enforce these market-specific advertised limits technically. Traders must keep every position within the separate exposure and drawdown rules; the terminal’s leverage display is not proof of VORNIX compliance. Check the instrument&apos;s actual trading hours in MT5.</p>
            </div>
          </div>
        </section>

        {/* Additional terms */}
        <section id="operations" className="mt-20 scroll-mt-28" aria-labelledby="operations-title">
        <h2 id="operations-title" className="mb-6 font-display text-3xl">Account decisions and fees</h2>
        <dl className="divide-y divide-vornix-border border-y border-vornix-border text-sm leading-6">
          <div className="grid gap-3 py-8 sm:grid-cols-[0.35fr_1fr] sm:gap-10">
            <dt className="font-semibold">Monitoring</dt>
            <dd className="max-w-3xl text-vornix-text-secondary">Monitoring is required. Missing or stale data is not a breach. Risk decisions cite the rule and verified report. For example, if a connection drops between two MT5 checks, VORNIX marks the gap and reconciles after service returns instead of inventing a loss at an unseen price.</dd>
          </div>
          <div className="grid gap-3 py-8 sm:grid-cols-[0.35fr_1fr] sm:gap-10">
            <dt className="font-semibold">Evaluation return offer</dt>
            <dd className="max-w-3xl text-vornix-text-secondary">After an eligible Beginner, Pro or Expert evaluation fails, VORNIX may issue one personal return offer with a randomly selected discount of 20%–80% from the original programme fee. The exact price is saved and shown before checkout for 14 days. A paid new attempt receives a different verified account; the prior evaluation history remains. Direct-Funded has no automatic evaluation return offer.</dd>
          </div>
          <div className="grid gap-3 py-8 sm:grid-cols-[0.35fr_1fr] sm:gap-10">
            <dt className="font-semibold">Fees and payment errors</dt>
            <dd className="max-w-3xl text-vornix-text-secondary">Programme fees are intended to be final once paid. There is no paid reset or self-service refund request. Contact Support about a duplicate payment, delivery error, or any right under applicable law. For example, a failed evaluation needs a new purchase; an eligible return offer may lower that new fee. Complete customer terms require review before public launch.</dd>
          </div>
            <div className="grid gap-3 py-8 sm:grid-cols-[0.35fr_1fr] sm:gap-10">
            <dt className="font-semibold">Outages</dt>
            <dd className="max-w-3xl text-vornix-text-secondary">When monitoring data is missing, VORNIX reconciles the session after service returns. A technical interruption alone never automatically fails an account.</dd>
          </div>
        </dl>
        </section>

        <div className="mt-14 flex flex-wrap items-center gap-x-6 gap-y-4 text-sm font-semibold">
          <Link href="/public/products" className="inline-flex min-h-12 items-center gap-2 text-vornix-accent underline-offset-4 hover:underline">Compare account sizes <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
          <Link href="/how-it-works" className="text-vornix-text-secondary underline-offset-4 hover:text-vornix-foreground hover:underline">See the customer journey</Link>
        </div>
      </section>
    </Container>
  );
}
