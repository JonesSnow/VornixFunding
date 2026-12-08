import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';

export function AuthShell({ eyebrow, title, intro, points, children }: {
  eyebrow: string;
  title: ReactNode;
  intro: ReactNode;
  points?: string[];
  children: ReactNode;
}) {
  return (
    <div className="mx-auto grid min-h-[calc(100vh-4.75rem)] max-w-7xl lg:grid-cols-[1fr_1fr]">
      <section className="auth-visual vx-paper flex flex-col justify-center border-t-2 border-vornix-accent px-5 py-12 sm:px-10 sm:py-16 lg:px-14">
        <p className="vx-kicker">{eyebrow}</p>
        <h1 className="vx-content-title mt-5">{title}</h1>
        <p className="mt-5 max-w-lg text-sm leading-7 sm:text-base">{intro}</p>
        {points && points.length > 0 && (
          <ul className="mt-8 hidden divide-y divide-vornix-border border-y border-vornix-border text-sm leading-6 lg:block">
            {points.map((point) => <li key={point} className="py-3">{point}</li>)}
          </ul>
        )}
        <Link href="/public/trading-rules" className="vx-text-link mt-6 w-fit">Read the trading rules <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </section>
      <section className="flex min-w-0 flex-col justify-center px-5 py-10 sm:px-10 lg:px-14 lg:py-16">
        {children}
      </section>
    </div>
  );
}
