import Link from 'next/link';
import { ArrowUpRight, Minus, Plus } from 'lucide-react';
import type { CatalogueAccount, CatalogueProgram } from '@/lib/products/public-framework';

function fee(account: CatalogueAccount) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: account.currency,
    minimumFractionDigits: Number.isInteger(account.fee) ? 0 : undefined,
  }).format(account.fee);
}

export function entryFee(accounts: CatalogueAccount[]) {
  const published = accounts.filter((account) => account.isPublished);
  const candidates = published.length ? published : accounts;
  const label = 'Starting fee';
  const [first] = candidates;
  if (!first || candidates.some((account) => account.currency !== first.currency)) {
    return { label, value: 'See fees by size' };
  }
  const lowest = candidates.reduce((a, b) => a.fee <= b.fee ? a : b);
  return { label, value: fee(lowest) };
}

function overallLoss(account: CatalogueAccount) {
  const type = account.stages[0]?.overallLossType ?? account.terms?.overallLossType;
  const qualifier = typeof type === 'string' ? ' ' + type.toLowerCase() : '';
  return account.overallLoss + '%' + qualifier;
}

function stageCount(account: CatalogueAccount) {
  const count = account.stages.length;
  return count === 0 ? 'Direct-Funded' : count === 1 ? '1 stage' : count + ' stages';
}

function commonValue(accounts: CatalogueAccount[], format: (account: CatalogueAccount) => string) {
  const values = new Set(accounts.map(format));
  return values.size === 1 ? [...values][0] : 'Varies by size';
}

export function ProgramRow({ program, expanded }: { program: CatalogueProgram; expanded?: boolean }) {
  const { accounts, name } = program;
  const entry = entryFee(accounts);
  const path = name === 'Beginner' ? 'The structured start' : name === 'Pro' ? 'A faster progression' : name === 'Expert' ? 'One stage to prove it' : 'Trade from day one';
  const number = name === 'Beginner' ? '01' : name === 'Pro' ? '02' : name === 'Expert' ? '03' : '04';
  return (
    // A visitor can open the native disclosure before React hydrates the page.
    <details className="home-program" open={expanded} suppressHydrationWarning>
      <summary>
        <span className="home-program-top"><span>{number} / 04</span><span className="home-disclosure" aria-hidden="true"><Plus size={18} /><Minus size={18} /></span></span>
        <span className="home-program-name"><small>{path}</small><strong>{name}</strong><small>{commonValue(accounts, stageCount)}</small></span>
        <span className="home-program-metrics">
          <span className="home-limit"><small>Daily loss</small>{commonValue(accounts, (account) => account.dailyLoss + '%')}</span>
          <span className="home-limit"><small>Overall loss</small>{commonValue(accounts, overallLoss)}</span>
        </span>
        <span className="home-program-fee"><small>{entry.label}</small><strong>{entry.value}</strong><span>Explore sizes <ArrowUpRight size={15} aria-hidden="true" /></span></span>
      </summary>
      <div className="home-size-list">
        <table>
          <caption className="sr-only">{name} account sizes, fees and rules</caption>
          <thead><tr><th scope="col">Account size</th><th scope="col">Programme fee</th><th scope="col">Loss limits</th></tr></thead>
          <tbody>
            {accounts.map((account) => (
              <tr key={account.id}>
                <th scope="row"><Link href={'/public/products?productId=' + encodeURIComponent(account.id)} aria-label={name + ' ' + account.size}>
                  {account.size}<ArrowUpRight size={15} aria-hidden="true" />
                </Link>{expanded && <small>{account.stages.length ? 'Stage one target ' + account.stages[0].target + '%' : 'Direct-Funded'}</small>}</th>
                <td>{fee(account)}<small>{account.isPublished ? 'Available' : 'Coming soon'}</small>{expanded && <small>{account.rewardShare}% reward share</small>}</td>
                <td><span>{account.dailyLoss}% daily</span><small>{overallLoss(account)} overall</small></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
