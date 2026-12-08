import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Eyebrow } from '@/components/design/editorial';

const destinations = [
  { href: '/admin/products', title: 'Programs and rules', detail: 'Review the finalized offers, account sizes, rules, and purchase availability.' },
  { href: '/admin/accounts', title: 'MT5 demo inventory', detail: 'Register demo accounts and review their verification status.' },
  { href: '/admin/monitoring', title: 'Local monitoring', detail: 'Check the Windows MT5 agent and its latest account snapshots.' },
];

export default function AdminSettingsPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-12 py-5 sm:py-10">
      <header className="border-b border-vornix-border pb-10">
        <Eyebrow className="mb-4">Platform configuration</Eyebrow>
        <h1 className="font-display text-5xl font-medium tracking-tight">System settings</h1>
        <p className="mt-5 max-w-xl leading-8 text-vornix-text-secondary">Risk and progression rules come from the finalized VORNIX rulebook. Account inventory and monitoring status are managed from the operational pages.</p>
      </header>

      <section className="grid gap-10 border-b border-vornix-border pb-12 sm:grid-cols-[0.65fr_1fr]">
        <h2 className="font-display text-3xl font-medium">Current operating limits</h2>
        <ul className="max-w-2xl divide-y divide-vornix-border text-sm leading-8 text-vornix-text-secondary">
          <li className="py-6">Fresh, connected MT5 snapshots drive risk calculations for daily and overall loss limits and stage targets.</li>
          <li className="py-6">Missing or stale monitoring data does not automatically fail an account.</li>
          <li className="py-6">Direct-wallet checkout creates a USDC or USDT quote when the public receiving address and selected network checks are ready. Paid orders without matching verified demo stock wait in the preparation queue. Reward transfers are not available.</li>
          <li className="py-6">The current model uses simulated MT5 demo accounts only.</li>
          <li className="py-6">Database mode follows the local development configuration. Use the backup and restore procedure for the selected database before maintenance.</li>
        </ul>
      </section>

      <nav aria-label="Configuration areas" className="divide-y divide-vornix-border border-y border-vornix-border">
        {destinations.map((item) => (
          <Link key={item.href} href={item.href} className="group grid gap-4 py-8 sm:grid-cols-[0.65fr_1fr_auto] sm:items-center sm:gap-8">
            <div>
              <h3 className="font-semibold group-hover:text-vornix-accent transition-colors">{item.title}</h3>
              <p className="mt-1 text-sm leading-7 text-vornix-text-secondary">{item.detail}</p>
            </div>
            <ArrowRight className="h-4 w-4 text-vornix-accent transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </Link>
        ))}
      </nav>
    </div>
  );
}
