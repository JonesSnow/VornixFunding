'use client';

import Link from 'next/link';
import { ArrowRight, Check } from 'lucide-react';
import { useState } from 'react';
import type { CatalogueProgram } from '@/lib/products/public-framework';
import { PurchaseAccountButton } from '@/components/products/PurchaseAccountButton';
import { Eyebrow } from '@/components/design/editorial';

function numberValue(value: unknown): number | null {
  return typeof value === 'number' ? value : null;
}

function objectValue(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function money(amount: number, currency: string) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
}

export function ProgramExplorer({ catalogueAvailable, checkoutConfigured, isAuthenticated, initialProductId, programs }: {
  catalogueAvailable: boolean;
  checkoutConfigured: boolean;
  isAuthenticated: boolean;
  initialProductId?: string;
  programs: CatalogueProgram[];
}) {
  const initialProgram = programs.find((item) => item.accounts.some((account) => account.id === initialProductId)) ?? programs[0];
  const initialAccount = initialProgram?.accounts.find((account) => account.id === initialProductId) ?? initialProgram?.accounts[0];
  const [selectedProgramId, setSelectedProgramId] = useState(initialProgram?.id ?? '');
  const [selectedAccountId, setSelectedAccountId] = useState(initialAccount?.id ?? '');
  const program = programs.find((item) => item.id === selectedProgramId) ?? programs[0];
  const account = program?.accounts.find((item) => item.id === selectedAccountId) ?? program?.accounts[0];

  function selectProgram(nextProgram: CatalogueProgram) {
    setSelectedProgramId(nextProgram.id);
    setSelectedAccountId(nextProgram.accounts[0]?.id ?? '');
  }

  const terms = objectValue(account?.terms);
  const payout = objectValue(terms?.payout);
  const leverage = objectValue(terms?.leverage);
  const permissions = objectValue(terms?.tradingPermissions);
  const newRulebook = objectValue(terms?.dailyLossCalculation)?.method === 'OPENING_EQUITY_FIXED_ALLOWANCE';
  const allowedStrategies = Array.isArray(permissions?.allowedStrategies)
    ? permissions.allowedStrategies.filter((value): value is string => typeof value === 'string') : [];
  const risk = objectValue(terms?.risk);
  const maxRiskPerTrade = numberValue(terms?.maxRiskPerTradePercent) ?? numberValue(risk?.maximumRiskPerTradePercent);
  const maxCombinedOpenRisk = numberValue(terms?.maxCombinedOpenRiskPercent) ?? numberValue(risk?.maximumCombinedOpenRiskPercent);
  const directFunded = Boolean(account && account.stages.length === 0);

  return (
    <div className="py-7 sm:py-9">
      {!catalogueAvailable && <p role="alert" className="mb-6 border border-vornix-warning px-4 py-3 text-sm text-vornix-text-secondary">The programme database is unavailable. Purchases will resume when it reconnects.</p>}

      {!program || !account ? (
        <div className="mt-10 rounded-lg border border-vornix-border py-12 text-center">
          <h2 className="font-display text-3xl font-medium">The finalized catalogue is unavailable.</h2>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-vornix-text-secondary">The rulebook could not be loaded. Refresh the page or contact support.</p>
        </div>
      ) : (
        <>
          <div className="space-y-7">
            <section aria-labelledby="choose-program">
              <h2 id="choose-program" className="mb-4 text-xl font-semibold">Choose your programme</h2>
              <div className="grid grid-cols-2 gap-px border border-vornix-border bg-vornix-border lg:grid-cols-4" role="group" aria-label="Program path">
                {programs.map((item) => {
                  const selected = item.id === program.id;
                  const first = item.accounts[0];
                  const count = first?.stages.length ?? 0;
                  const fee = Math.min(...item.accounts.map((offer) => offer.fee));
                  return (
                    <button key={item.id} type="button" aria-label={item.name} aria-pressed={selected}
                      aria-controls="program-details" onClick={() => selectProgram(item)}
                      className={selected ? 'vx-catalogue-option vx-catalogue-option-selected' : 'vx-catalogue-option'}>
                      <span className="flex items-center justify-between gap-2 text-base font-semibold sm:text-lg">{item.name}{selected && <Check size={16} className="shrink-0" aria-hidden="true" />}</span>
                      <span className="mt-2 block text-xs">{count ? count + (count === 1 ? ' evaluation stage' : ' evaluation stages') : 'Direct programme'}</span>
                      {first && <span className="mt-4 block text-xs">From <strong className="ml-1 font-mono text-sm tabular">{money(fee, first.currency)}</strong></span>}
                    </button>
                  );
                })}
              </div>
            </section>
            <section aria-labelledby="choose-size">
              <h2 id="choose-size" className="mb-3 text-sm font-semibold">Select an account size</h2>
              <div className="flex flex-wrap gap-2" role="group" aria-label={program.name + ' account sizes'}>
                {program.accounts.map((item) => (
                  <button key={item.id} type="button" aria-pressed={item.id === account.id} aria-controls="program-details"
                    onClick={() => setSelectedAccountId(item.id)}
                    className="min-h-11 min-w-14 border border-vornix-border-strong px-3 font-mono text-sm font-semibold hover:border-vornix-accent aria-pressed:border-vornix-accent aria-pressed:bg-vornix-accent aria-pressed:text-vornix-ink">
                    {item.size}
                  </button>
                ))}
              </div>
            </section>
          </div>

          {/* Selection summary */}
          <div className="mt-7 border-y border-vornix-border-strong bg-vornix-panel">

            <div className="p-5 sm:p-6 grid gap-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-8">
              <div>
                <p className="text-sm font-semibold text-vornix-foreground">{program.name} {account.size}</p>
                <p className="mt-2.5 flex items-baseline gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Program fee</span>
                  <span className="font-display text-xl font-semibold tabular text-vornix-foreground">{money(account.fee, account.currency)}</span>
                </p>
              </div>
              {account.isPublished ? <PurchaseAccountButton productId={account.id} baseFee={account.fee} currency={account.currency} isAuthenticated={isAuthenticated} checkoutConfigured={checkoutConfigured} /> : (
                <p className="text-xs leading-6 text-vornix-text-tertiary" role="status">Purchases for this size are currently unavailable. Contact support for help.</p>
              )}
            </div>
          </div>

          {/* Details */}
          <section id="program-details" aria-labelledby="selected-program-title" className="mt-8 grid min-w-0 overflow-hidden rounded-lg border border-vornix-border lg:grid-cols-[0.8fr_1.2fr]">
            <div className="relative min-w-0 bg-vornix-bg-secondary p-6 sm:p-8 lg:border-r lg:border-vornix-border lg:pr-10">
              <Eyebrow className="mb-4">{program.name}</Eyebrow>
              <h2 id="selected-program-title" className="font-display text-4xl font-semibold leading-tight tracking-[-0.03em] sm:text-5xl">{account.size}</h2>
              <p className="mt-5 max-w-md text-sm leading-7 text-vornix-text-secondary">{program.description}</p>
              <dl className="mt-7 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-vornix-border pt-6 text-sm">
                <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Path</dt><dd className="mt-2 font-medium text-vornix-foreground">{directFunded ? 'Direct-Funded' : `${account.stages.length} evaluation stage${account.stages.length === 1 ? '' : 's'}`}</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Reward share</dt><dd className="mt-2 font-medium tabular text-vornix-foreground">{account.rewardShare}%</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Daily loss limit</dt><dd className="mt-2 font-medium tabular text-vornix-foreground">{account.dailyLoss}%</dd></div>
                <div><dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">Overall loss limit</dt><dd className="mt-2 font-medium tabular text-vornix-foreground">{account.overallLoss}% {account.stages[0]?.overallLossType.toLowerCase() ?? String(terms?.overallLossType ?? 'STATIC').toLowerCase()}</dd></div>
              </dl>

              <div className="mt-7 border-t border-vornix-border pt-6 text-sm leading-7 text-vornix-text-secondary">
                <h3 className="font-semibold text-vornix-foreground">Reward terms · transfers not active</h3>
                <p className="mt-3">The finalized rulebook lists reward eligibility after {numberValue(payout?.firstPayoutAfterCalendarDays) ?? 14} calendar days, then every {numberValue(payout?.intervalCalendarDays) ?? 14} days. The listed minimum is {money(numberValue(payout?.minimumAmount) ?? 50, account.currency)}; identity verification is required before a first eligibility review.</p>
                {directFunded && <p className="mt-3">Direct-Funded terms list {numberValue(payout?.minimumTradingDaysBeforeFirstPayout) ?? 'the stated number of'} qualifying trading days. The best day must be no more than {numberValue(payout?.bestDayConsistencyLimitPercent) ?? 'the stated share'}% of total net profit for eligibility; additional profit can restore eligibility.</p>}
                <p className="mt-3 text-xs text-vornix-text-tertiary">Reward calculations, approvals and transfers are not active. Review the account terms before purchasing.</p>
              </div>

              <div className="mt-7 border-t border-vornix-border pt-6 text-xs leading-6 text-vornix-text-tertiary">
                Pay in USDC or USDT on a supported network. After confirmation, VORNIX assigns or prepares a verified trading account matching this programme and size. Monitoring starts at assignment; a fresh account check activates the evaluation when it passes.
              </div>
            </div>

            <div className="min-w-0 p-6 sm:p-8 lg:pl-10">
              <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
                <div>
                  <h3 className="font-display text-2xl font-semibold sm:text-3xl">{directFunded ? 'Direct-Funded rules' : 'Evaluation stages'}</h3>
                  <p className="mt-2 text-sm text-vornix-text-secondary">{program.name} · {account.size}</p>
                </div>
                <Link href="/public/trading-rules" className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline">Full rulebook <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </div>

              {account.stages.length > 0 ? (
                  <div className="mt-6 min-w-0">
                  <div className="divide-y divide-vornix-border border-y border-vornix-border sm:hidden" role="list" aria-label={`${program.name} ${account.size} stage rules`}>
                    {account.stages.map((stage) => (
                      <article key={stage.name} role="listitem" className="py-5">
                        <div className="flex items-baseline justify-between gap-5">
                          <h4 className="text-sm font-semibold">{stage.name}</h4>
                          <span className="text-xs text-vornix-text-tertiary">{stage.tradingDays} minimum days</span>
                        </div>
                        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                          <div><dt className="text-xs text-vornix-text-tertiary">Profit target</dt><dd className="mt-2 font-semibold tabular">{stage.target}%</dd></div>
                          <div><dt className="text-xs text-vornix-text-tertiary">Daily loss</dt><dd className="mt-2 tabular">{stage.dailyLoss}%</dd></div>
                          <div><dt className="text-xs text-vornix-text-tertiary">Overall loss</dt><dd className="mt-2 tabular">{stage.overallLoss}% {stage.overallLossType.toLowerCase()}</dd></div>
                          <div><dt className="text-xs text-vornix-text-tertiary">Minimum days</dt><dd className="mt-2 tabular">{stage.tradingDays}</dd></div>
                        </dl>
                      </article>
                    ))}
                  </div>
                  <div className="hidden min-w-0 overflow-x-auto rounded-lg border border-vornix-border sm:block">
                    <table className="w-full min-w-[560px] border-collapse text-left">
                      <thead><tr className="border-b border-vornix-border bg-vornix-panel text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary"><th scope="col" className="py-3.5 pl-4 pr-3 font-medium">Stage</th><th scope="col" className="px-3 py-3.5 font-medium">Profit target</th><th scope="col" className="px-3 py-3.5 font-medium">Daily loss</th><th scope="col" className="px-3 py-3.5 font-medium">Overall loss</th><th scope="col" className="py-3.5 pl-3 pr-4 font-medium">Minimum days</th></tr></thead>
                      <tbody className="divide-y divide-vornix-border">
                        {account.stages.map((stage) => <tr key={stage.name} className="text-sm transition-colors hover:bg-white/[0.02]"><th scope="row" className="py-4 pl-4 pr-3 font-semibold text-vornix-foreground">{stage.name}</th><td className="px-3 py-4 font-semibold tabular text-vornix-accent">{stage.target}%</td><td className="px-3 py-4 tabular text-vornix-text-secondary">{stage.dailyLoss}%</td><td className="px-3 py-4 tabular text-vornix-text-secondary">{stage.overallLoss}% {stage.overallLossType.toLowerCase()}</td><td className="py-4 pl-3 pr-4 tabular text-vornix-text-secondary">{stage.tradingDays}</td></tr>)}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <dl className="mt-6 divide-y divide-vornix-border border-y border-vornix-border text-sm">
                  <div className="grid gap-1 py-5 sm:grid-cols-[0.7fr_1fr]"><dt className="font-medium">Evaluation target</dt><dd className="text-vornix-text-secondary">None. Trading begins in the Direct-Funded phase.</dd></div>
                  <div className="grid gap-1 py-5 sm:grid-cols-[0.7fr_1fr]"><dt className="font-medium">Daily and overall loss</dt><dd className="text-vornix-text-secondary">{account.dailyLoss}% daily · {account.overallLoss}% {String(terms?.overallLossType ?? 'STATIC').toLowerCase()} overall</dd></div>
                </dl>
              )}

              <dl className="mt-6 grid gap-x-8 border-y border-vornix-border text-sm sm:grid-cols-2" aria-label="Maximum risk limits">
                <div className="grid gap-1 py-5"><dt className="font-medium">Risk per trade</dt><dd className="text-vornix-text-secondary">{maxRiskPerTrade === null ? 'Not specified' : `Maximum ${maxRiskPerTrade}%`}</dd></div>
                <div className="grid gap-1 py-5"><dt className="font-medium">Combined open risk</dt><dd className="text-vornix-text-secondary">{maxCombinedOpenRisk === null ? 'Not specified' : `Maximum ${maxCombinedOpenRisk}%`}</dd></div>
              </dl>

              <div className="mt-6 grid gap-5 border-t border-vornix-border pt-5 sm:grid-cols-2">
                <div>
                  <h4 className="text-sm font-semibold">Leverage by market</h4>
                  <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">Published schedule: Forex 1:{numberValue(leverage?.forex) ?? '—'} · Metals 1:{numberValue(leverage?.metals) ?? '—'} · Indices 1:{numberValue(leverage?.indices) ?? '—'} · Energies 1:{numberValue(leverage?.energies) ?? '—'} · Crypto 1:{numberValue(leverage?.crypto) ?? '—'}. The actual MT5 broker setting may be higher; these market-specific figures are not currently enforced by the app.</p>
                </div>
                <div>
                  <h4 className="text-sm font-semibold">Trading conditions</h4>
                  <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">{allowedStrategies.length ? allowedStrategies.join(', ') : 'Read the full rulebook for the permitted strategies.'} are permitted within the stated risk limits. Prohibited conduct requires review of actual evidence.</p>
                  {newRulebook && <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">No EAs, VPS, grid or copy trading. Manual martingale is {terms?.manualMartingaleAllowed === true ? 'permitted within risk limits' : 'prohibited'} on this path. A qualifying day needs a completed trade held at least 60 seconds. The 30% best-day check applies to {directFunded ? 'reward eligibility' : 'each stage pass'}; 30 UTC days without a qualifying trade fails the active account.</p>}
                </div>
              </div>
            </div>
          </section>

          {/* Bottom CTA */}
          <div className="mt-10 border-y border-vornix-border bg-vornix-panel">
            <div className="p-6 sm:p-8 grid gap-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <h2 className="font-display text-2xl font-semibold sm:text-3xl">Ready to purchase this account?</h2>
                <p className="mt-3 max-w-2xl text-sm leading-7 text-vornix-text-secondary">Apply a discount code at checkout or pay the remaining fee in USDC. Follow account assignment in your dashboard after confirmation.</p>
              </div>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-4 text-sm font-semibold">
                {account?.isPublished && <PurchaseAccountButton productId={account.id} baseFee={account.fee} currency={account.currency} isAuthenticated={isAuthenticated} checkoutConfigured={checkoutConfigured} />}
                <Link href="/how-it-works" className="inline-flex min-h-12 items-center gap-2 text-vornix-text-secondary underline-offset-4 hover:text-vornix-foreground hover:underline">How it works <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
