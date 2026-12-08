import Link from 'next/link';
import Image from 'next/image';
import { Container } from './Container';

const groups = [
  { title: 'Evaluations', links: [
    ['/public/products', 'Programs'], ['/public/trading-rules', 'Trading rules'],
    ['/how-it-works', 'How it works'], ['/public/pricing', 'Pricing'], ['/public/profits', 'Reward terms'],
  ] },
  { title: 'VORNIX', links: [['/about', 'Our vision'], ['/public/offers', 'Referral Program'], ['/faq', 'FAQ'], ['/contact', 'Contact']] },
  { title: 'Legal', links: [['/terms', 'Terms'], ['/privacy', 'Privacy'], ['/public/legal', 'Legal notices']] },
];

export function SiteFooter() {
  return (
    <footer className="border-t border-vornix-border bg-vornix-bg">
      <Container className="pt-12 sm:pt-16">
        <div className="grid grid-cols-2 gap-8 md:grid-cols-[1.6fr_1fr_1fr_1fr]">
          <div className="col-span-2 md:col-span-1">
            <Link href="/" className="inline-flex min-h-11 items-center" aria-label="VORNIX home">
              <Image src="/brand/vornix-logo.svg" alt="" width={180} height={37} className="h-auto w-[180px]" />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-7 text-vornix-text-secondary">A serious path for traders building skill, discipline and consistency.</p>
            <nav aria-label="VORNIX social channels" className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-sm">
              {[
                ['https://www.instagram.com/vornixfunding/', 'Instagram'],
                ['https://www.facebook.com/profile.php?id=61597150856325', 'Facebook'],
                ['https://www.threads.com/@vornixfunding', 'Threads'],
                ['https://t.me/vornixtraders', 'Telegram'],
              ].map(([href, label]) => <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="text-vornix-text-secondary underline-offset-4 hover:text-vornix-accent hover:underline">{label}</a>)}
            </nav>
          </div>
          {groups.map(({ title, links }) => (
            <nav key={title} aria-label={title}>
              <h2 className="text-sm font-semibold text-vornix-text-primary">{title}</h2>
              <ul className="mt-3 space-y-1">
                {links.map(([href, label]) => <li key={href}><Link href={href} className="inline-flex min-h-8 items-center text-sm text-vornix-text-secondary underline-offset-4 hover:text-vornix-accent hover:underline">{label}</Link></li>)}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-10 flex flex-wrap justify-between gap-3 border-t border-vornix-border py-6 text-xs text-vornix-text-tertiary">
          <p>© 2026 VORNIX</p><Link href="/terms" className="hover:text-vornix-accent hover:underline">Account terms</Link>
        </div>
      </Container>
    </footer>
  );
}
