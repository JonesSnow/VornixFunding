import * as React from 'react';
import Link from 'next/link';
import { cn } from '@/lib/utils';

/**
 * VORNIX premium editorial primitives.
 * Shared across public, trader and admin surfaces so every page reads as
 * one designed system rather than assembled pages.
 */

/** Small-caps eyebrow label with optional hairline lead. */
export function Eyebrow({
  children,
  className,
  clean = false,
}: {
  children: React.ReactNode;
  className?: string;
  clean?: boolean;
}) {
  return <p className={cn(clean ? 'vornix-eyebrow--clean' : 'vornix-eyebrow', className)}>{children}</p>;
}

/** Consistent premium page header for interior pages. */
export function PageHeader({
  eyebrow,
  title,
  intro,
  className,
  rule = true,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  intro?: React.ReactNode;
  className?: string;
  rule?: boolean;
}) {
  return (
    <header className={cn('atlas-section-heading border-b border-vornix-border pb-12 sm:pb-16', className)}>
      <div className="max-w-3xl">
        {eyebrow ? <Eyebrow className="mb-6">{eyebrow}</Eyebrow> : null}
        <h1 className="font-display text-4xl font-semibold leading-[1.0] tracking-[-0.04em] sm:text-5xl">{title}</h1>
        {intro ? <p className="mt-6 text-base leading-8 text-vornix-text-secondary sm:text-lg sm:leading-9">{intro}</p> : null}
        {rule && <div className="mt-8"><div className="vornix-rule w-20" /></div>}
      </div>
    </header>
  );
}

/** Section heading with eyebrow, title, intro, optional action. */
export function SectionHeading({
  eyebrow,
  title,
  intro,
  align = 'left',
  className,
  action,
  rule = true,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  intro?: React.ReactNode;
  align?: 'left' | 'center';
  className?: string;
  action?: React.ReactNode;
  rule?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-col gap-7',
        align === 'center' && 'items-center text-center',
        action && 'md:flex-row md:items-end md:justify-between',
        className,
      )}
    >
      <div className={cn('max-w-2xl', align === 'center' && 'mx-auto')}>
        {eyebrow ? <Eyebrow className="mb-5">{eyebrow}</Eyebrow> : null}
        <h2 className="font-display text-4xl font-semibold leading-[0.98] tracking-[-0.035em] sm:text-5xl">{title}</h2>
        {intro ? <p className="mt-6 text-base leading-8 text-vornix-text-secondary sm:text-lg sm:leading-9">{intro}</p> : null}
        {rule && <div className="mt-8"><div className="vornix-rule w-20" /></div>}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

/** Large metric display with label, value and note. */
export function Stat({
  label,
  value,
  note,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  note?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('py-5', className)}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-vornix-text-tertiary">{label}</p>
      <p className="mt-3 font-display text-3xl font-semibold tabular text-vornix-foreground sm:text-4xl">{value}</p>
      {note ? <p className="mt-2 text-xs leading-5 text-vornix-text-tertiary">{note}</p> : null}
    </div>
  );
}

/** Elevated editorial surface. */
export function Surface({
  children,
  className,
  as: Tag = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  as?: React.ElementType;
}) {
  return <Tag className={cn('vornix-surface rounded-lg', className)}>{children}</Tag>;
}

type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'accent';

const toneStyles: Record<Tone, string> = {
  neutral: 'border-vornix-border bg-vornix-surface text-vornix-text-secondary',
  success: 'border-vornix-success/40 bg-vornix-success/10 text-vornix-success',
  warning: 'border-vornix-warning/40 bg-vornix-warning/10 text-vornix-warning',
  danger: 'border-vornix-error/40 bg-vornix-error/10 text-vornix-error',
  accent: 'border-vornix-accent/40 bg-vornix-accent/10 text-vornix-accent',
};

export function StatusPill({ tone = 'neutral', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-[0.08em]', toneStyles[tone], className)}>
      {children}
    </span>
  );
}

/** Labelled figure used in data-dense comparison and admin surfaces. */
export function DataPoint({
  label,
  value,
  hint,
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  hint?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('min-w-0', className)}>
      <dt className="text-[10px] font-semibold uppercase tracking-[0.14em] text-vornix-text-tertiary">{label}</dt>
      <dd className="mt-1.5 font-display text-xl font-semibold tabular text-vornix-foreground">{value}</dd>
      {hint ? <p className="mt-1 text-xs leading-5 text-vornix-text-tertiary">{hint}</p> : null}
    </div>
  );
}

/** Labelled metric strip for data-dense surfaces. */
export function MetricRow({
  label,
  value,
  tone = 'neutral',
  className,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
  className?: string;
}) {
  const toneStyles: Record<string, string> = {
    neutral: 'text-vornix-foreground',
    success: 'text-vornix-success',
    warning: 'text-vornix-accent',
    danger: 'text-vornix-error',
  };
  return (
    <div className={cn('flex items-center justify-between gap-4 border-b border-vornix-border py-3.5', className)}>
      <span className="text-sm text-vornix-text-secondary">{label}</span>
      <span className={cn('font-display text-lg font-semibold tabular', toneStyles[tone])}>{value}</span>
    </div>
  );
}

/** Arrow text link with consistent hit area and hover treatment. */
export function ArrowLink({
  href,
  children,
  className,
  external,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  external?: boolean;
}) {
  const classes = cn(
    'group inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-vornix-accent underline-offset-4 hover:underline',
    className,
  );
  const arrow = (
    <svg viewBox="0 0 16 16" aria-hidden="true" className="h-4 w-4 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="1.6">
      <path d="M3 8h9M8.5 4l4 4-4 4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  if (external) {
    return <a href={href} className={classes}>{children}{arrow}</a>;
  }
  return <Link href={href} className={classes}>{children}{arrow}</Link>;
}

/** Numbered step — used in process journeys and onboarding. */
export function StepNumber({ number }: { number: string }) {
  return (
    <span className="flex items-center gap-2">
      <span aria-hidden="true" className="font-display text-sm font-semibold text-vornix-accent tabular">{number}</span>
      <span aria-hidden="true" className="h-[1px] flex-1 bg-vornix-border" />
    </span>
  );
}

/** Icon chip — circle with accent border and fill. */
export function IconChip({ icon, size = 10 }: { icon: React.ReactNode; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="grid place-items-center rounded-md border border-vornix-accent/30 bg-vornix-accent/10"
      style={{ width: `${size}rem`, height: `${size}rem` }}
    >
      <span className={`h-${size * 0.5} w-${size * 0.5} text-vornix-accent`}>{icon}</span>
    </span>
  );
}

/** Brass accent bar — vertical or horizontal rule. */
export function AccentBar({ orientation = 'vertical' }: { orientation?: 'vertical' | 'horizontal' }) {
  return (
    <div
      className={cn(
        orientation === 'vertical' ? 'w-1.5 h-full' : 'h-1.5 w-full',
        'bg-vornix-accent rounded-full',
      )}
    />
  );
}

/** Divider with centred text between two hairlines. */
export function Divider({ text }: { text?: string }) {
  return (
    <div className="flex items-center gap-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-text-tertiary">
      <div className="flex-1 h-[1px] bg-vornix-border" />
      {text && <span>{text}</span>}
      <div className="flex-1 h-[1px] bg-vornix-border" />
    </div>
  );
}

/** Ornamental brass dot row — decorative accent between sections. */
export function DotRow({ count = 3 }: { count?: number }) {
  return (
    <div className="flex items-center justify-center gap-2">
      {Array.from({ length: count }).map((_, i) => (
        <span key={i} className="vornix-dot h-1 w-1 rounded-full bg-vornix-accent" />
      ))}
    </div>
  );
}

/** Container section wrapper with consistent padding. */
export function Section({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn('py-20 sm:py-28', className)}>{children}</section>;
}

/** Simple data table for activity and log surfaces. */
export function ActivityTable({
  headings,
  rows,
}: {
  headings: string[];
  rows: { id: string; values: (string | number)[] }[];
}) {
  return (
    <div className="min-w-0 max-w-full overflow-x-auto border border-vornix-border rounded-lg bg-vornix-surface">
      <table className="w-full text-left text-sm">
        <thead className="bg-vornix-panel">
          <tr>
            {headings.map((h, i) => (
              <th key={i} scope="col" className="px-4 py-3 [&:not(:last-child)]:pr-2 [&:not(:first-child)]:pl-2 font-semibold uppercase text-[10px] tracking-[0.12em] text-vornix-text-tertiary">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-vornix-border">
          {rows.map((row) => (
            <tr key={row.id} className="transition-colors hover:bg-white/[0.02]">
              {row.values.map((value, i) => (
                <td key={i} className="px-4 py-3 [&:not(:last-child)]:pr-2 [&:not(:first-child)]:pl-2 text-vornix-text-secondary">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
