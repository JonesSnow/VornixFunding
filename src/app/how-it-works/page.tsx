import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { Container } from '@/components/layout/Container';
import { PublicShell } from '@/components/layout/PublicShell';

export const metadata: Metadata = {
  title: 'How Prop Firm Evaluations Work',
  description: 'Learn how VORNIX Funding evaluations work: compare programmes, place an order, receive account access and follow your trading progress.',
  alternates: { canonical: '/how-it-works' },
};

const purchaseIncludes = [
  { title: 'A defined trading path', detail: 'Your programme, account size, fee, stage targets and loss limits are shown before checkout. Those terms stay with your order.' },
  { title: 'A trading account', detail: 'After confirmation, we assign a verified account of the purchased size. If matching stock is being prepared, your order stays in the delivery queue.' },
  { title: 'A record of your progress', detail: 'Your dashboard shows verified balance, equity, trading days, limits and stage decisions. Monitoring checks new reports against your rules.' },
];

const steps = [
  ['Choose your path', 'Beginner has three evaluation stages, Pro has two and Expert has one. Direct-Funded starts without an evaluation target. Compare the sizes, fees and exact rules before deciding.'],
  ['Create your profile', 'Register with your email, enter its verification code and sign in. Your profile keeps orders, account access and trading history together.'],
  ['Place your order', 'Apply an eligible code if you have one. A fully discounted order has no transfer; otherwise checkout shows the exact amount, supported coin, network and receiving wallet before you send.'],
  ['Receive account access', 'After order confirmation, VORNIX assigns a matching verified account or queues preparation. We email your broker, server, login and trading password. A fresh account check activates the evaluation automatically.'],
  ['Trade and follow your limits', 'Trade in MT5 and use the dashboard to follow recorded equity, daily and overall loss headroom, qualifying days and stage progress. Reports arrive in a rotating cycle, so the dashboard shows the last verified time.'],
  ['Reach the next decision', 'Meeting the target, minimum days and consistency rule advances an evaluation stage when verified. A hard rule breach closes the current evaluation and records why. Your history remains available in either case.'],
] as const;

export default function HowItWorksPage() {
  return (
    <PublicShell>
      <Container className="py-8 sm:py-10">
        <header className="atlas-section-heading">
          <div>
            <p className="home-eyebrow">The VORNIX journey</p>
            <h1 className="mt-5 max-w-3xl text-4xl leading-tight sm:text-5xl">Know what you are buying. Know what comes next.</h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-vornix-text-secondary">From choosing a programme to reading your first trading report, each step has a clear purpose and a visible result.</p>
          </div>
        </header>
      </Container>

      <Container className="grid gap-10 border-b border-vornix-border py-12 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] md:gap-20 sm:py-16">
        <h2 className="font-display text-3xl leading-tight sm:text-4xl">What is a prop firm?</h2>
        <div className="max-w-2xl space-y-5 text-base leading-8 text-vornix-text-secondary">
          <p>A proprietary trading firm uses its own rules to assess a trader&apos;s decisions and risk. A trading evaluation lets you demonstrate how you trade against published objectives instead of relying on the size of your personal account alone.</p>
          <p><strong className="text-vornix-foreground">What VORNIX offers today:</strong> structured trading evaluations with published rules, account access and monitoring. The accounts use simulated trading; the programme fee does not buy the displayed account balance, live capital, employment or a guaranteed reward.</p>
          <p>“Direct-Funded” is the programme name for a path without an evaluation target. It does not provide live capital.</p>
        </div>
      </Container>

      <Container className="py-12 sm:py-16" id="included">
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div><p className="home-eyebrow">Your purchase</p><h2 className="mt-4 font-display text-3xl sm:text-4xl">What you receive</h2></div>
          <Link href="/public/products" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-vornix-accent hover:underline">See account sizes <ArrowUpRight size={16} aria-hidden="true" /></Link>
        </div>
        <div className="mt-8 grid gap-0 border-t border-vornix-border md:grid-cols-3">
          {purchaseIncludes.map((item) => <article key={item.title} className="border-b border-vornix-border py-7 md:border-l md:px-8 md:first:border-l-0 md:first:pl-0">
            <h3 className="text-lg font-semibold text-vornix-foreground">{item.title}</h3>
            <p className="mt-3 text-sm leading-7 text-vornix-text-secondary">{item.detail}</p>
          </article>)}
        </div>
      </Container>

      <section className="border-y border-vornix-border bg-vornix-bg-secondary py-14 sm:py-20" aria-labelledby="journey-steps-title">
        <Container>
          <p className="home-eyebrow">From order to outcome</p>
          <h2 id="journey-steps-title" className="mt-4 max-w-2xl font-display text-3xl leading-tight sm:text-4xl">Six steps. A visible record at each one.</h2>
          <ol className="mt-9 border-t border-vornix-border">
            {steps.map(([title, detail], index) => <li key={title} className="grid gap-3 border-b border-vornix-border py-7 sm:grid-cols-[3rem_minmax(0,0.7fr)_minmax(0,1.3fr)] sm:gap-8">
              <span className="font-mono text-sm tabular text-vornix-accent">{String(index + 1).padStart(2, '0')}</span>
              <h3 className="font-display text-xl font-semibold text-vornix-foreground">{title}</h3>
              <p className="max-w-2xl text-sm leading-7 text-vornix-text-secondary">{detail}</p>
            </li>)}
          </ol>
        </Container>
      </section>

      <Container className="grid gap-10 py-14 md:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] md:gap-20 sm:py-20">
        <div><p className="home-eyebrow">After the decision</p><h2 className="mt-4 font-display text-3xl leading-tight sm:text-4xl">What happens if you pass or fail?</h2></div>
        <div className="divide-y divide-vornix-border border-y border-vornix-border">
          <div className="py-6"><h3 className="font-semibold">If you pass a stage</h3><p className="mt-2 text-sm leading-7 text-vornix-text-secondary">The completed assignment closes, and the next stage receives a fresh matching account when verified stock is ready. Your new stage has its own target and risk record.</p></div>
          <div className="py-6"><h3 className="font-semibold">If a hard rule is breached</h3><p className="mt-2 text-sm leading-7 text-vornix-text-secondary">The evaluation closes with a recorded reason. You and the administrator are notified. An eligible failed evaluation may receive a separate discounted new-purchase offer; the old account and history are never silently reset.</p></div>
          <div className="py-6"><h3 className="font-semibold">About rewards</h3><p className="mt-2 text-sm leading-7 text-vornix-text-secondary">The rulebook lists future reward eligibility terms, but reward requests, approval and transfers are not active in this release. Completing a stage does not currently trigger a cash payment.</p></div>
        </div>
      </Container>

      <section className="border-t border-vornix-border bg-vornix-panel py-12 sm:py-16">
        <Container className="flex flex-wrap items-center justify-between gap-8">
          <div><h2 className="font-display text-2xl sm:text-3xl">Ready to compare the paths?</h2><p className="mt-2 max-w-xl text-sm leading-7 text-vornix-text-secondary">Start with the account size, then read the rules that will govern it.</p></div>
          <div className="flex flex-wrap gap-3">
            <Link href="/public/products" className="inline-flex min-h-12 items-center gap-2 bg-vornix-accent px-5 text-sm font-semibold text-vornix-ink hover:bg-vornix-accent-hover">Compare programmes <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="/public/trading-rules" className="inline-flex min-h-12 items-center gap-2 border border-vornix-border-strong px-5 text-sm font-semibold hover:border-vornix-accent">Read every rule</Link>
            <Link href="/public/register" className="inline-flex min-h-12 items-center gap-2 px-2 text-sm font-semibold text-vornix-accent hover:underline">Create a profile <ArrowUpRight size={16} aria-hidden="true" /></Link>
          </div>
        </Container>
      </section>
    </PublicShell>
  );
}
