'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check, Loader2, Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
import { ProductCategory } from '@/types';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type DiscountRedemption = {
  id: string;
  codeValue: string;
  baseAmount: string;
  discountAmount: string;
  finalAmount: string;
  redeemedAt: string;
  customer: { id: string; name: string | null; email: string };
  order: { id: string; status: string; currency: string };
};

type DiscountCodeRecord = {
  id: string;
  code: string;
  kind: 'PERCENTAGE' | 'FIXED';
  value: string;
  isActive: boolean;
  showPublicly: boolean;
  archivedAt: string | null;
  startsAt: string | null;
  expiresAt: string | null;
  maxRedemptions: number | null;
  redeemedCount: number;
  maxRedemptionsPerCustomer: number;
  productCategory: ProductCategory | null;
  createdAt: string;
  _count: { redemptions: number };
  redemptions: DiscountRedemption[];
};

const categoryNames: Record<ProductCategory, string> = {
  [ProductCategory.BEGINNER]: 'Beginner',
  [ProductCategory.PRO]: 'Pro',
  [ProductCategory.EXPERT]: 'Expert',
  [ProductCategory.DIRECT_FUNDED]: 'Direct-Funded',
};

const dateLabel = (value: string | null) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : 'No date limit';

export function DiscountCodeManager() {
  const [codes, setCodes] = useState<DiscountCodeRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [workingId, setWorkingId] = useState('');
  const [confirmingId, setConfirmingId] = useState('');
  const [view, setView] = useState<'current' | 'archived'>('current');
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [draft, setDraft] = useState({
    code: '',
    kind: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED',
    value: '',
    maxRedemptions: '',
    maxRedemptionsPerCustomer: '1',
    productCategory: '' as ProductCategory | '',
    startsAt: '',
    expiresAt: '',
  });

  const loadCodes = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const response = await fetch(`/api/admin/discount-codes${view === 'archived' ? '?archived=1' : ''}`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Discount codes could not be loaded');
      setCodes(result.codes ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Discount codes could not be loaded');
    } finally {
      setLoading(false);
    }
  }, [view]);

  useEffect(() => { void loadCodes(); }, [loadCodes]);

  const summary = useMemo(() => ({
    total: codes.length,
    active: codes.filter((code) => code.isActive).length,
    redeemed: codes.reduce((sum, code) => sum + code._count.redemptions, 0),
  }), [codes]);

  function changeView(next: 'current' | 'archived') {
    if (next === view) return;
    setConfirmingId('');
    setCodes([]);
    setView(next);
  }

  async function createCode(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/discount-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          value: draft.value,
          maxRedemptions: draft.maxRedemptions === '' ? null : Number(draft.maxRedemptions),
          maxRedemptionsPerCustomer: Number(draft.maxRedemptionsPerCustomer),
          productCategory: draft.productCategory || null,
          startsAt: draft.startsAt ? new Date(draft.startsAt).toISOString() : null,
          expiresAt: draft.expiresAt ? new Date(draft.expiresAt).toISOString() : null,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Discount code could not be created');
      setNotice(`${result.code.code} was created inactive. Review the terms, then activate it when it is ready to use.`);
      setDraft({ code: '', kind: 'PERCENTAGE', value: '', maxRedemptions: '', maxRedemptionsPerCustomer: '1', productCategory: '', startsAt: '', expiresAt: '' });
      await loadCodes();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Discount code could not be created');
    } finally {
      setSaving(false);
    }
  }

  async function setActive(code: DiscountCodeRecord) {
    setWorkingId(code.id);
    setLoadError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/discount-codes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: code.id, isActive: !code.isActive }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Discount code could not be updated');
      setCodes((current) => current.map((item) => item.id === code.id ? { ...item, isActive: result.code.isActive, showPublicly: result.code.showPublicly } : item));
      setNotice(`${code.code} is now ${result.code.isActive ? 'active' : 'inactive'}.`);
      await loadCodes();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Discount code could not be updated');
    } finally {
      setWorkingId('');
    }
  }

  async function setPublic(code: DiscountCodeRecord) {
    setWorkingId(code.id);
    setLoadError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/discount-codes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: code.id, showPublicly: !code.showPublicly }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Website visibility could not be updated');
      setCodes((current) => current.map((item) => item.id === code.id ? { ...item, showPublicly: result.code.showPublicly } : item));
      setNotice(`${code.code} is ${result.code.showPublicly ? 'now shown on the website' : 'hidden from the website'}.`);
      await loadCodes();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Website visibility could not be updated');
    } finally {
      setWorkingId('');
    }
  }

  async function removeCode(code: DiscountCodeRecord) {
    setWorkingId(code.id);
    setLoadError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/discount-codes', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: code.id }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Discount code could not be removed');
      setCodes((current) => current.filter((item) => item.id !== code.id));
      setConfirmingId('');
      setNotice(result.removed === 'archived'
        ? `${code.code} was archived. Its order history is preserved and it cannot be used again.`
        : `${code.code} was deleted. It had no recorded uses.`);
      await loadCodes();
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Discount code could not be removed');
    } finally {
      setWorkingId('');
    }
  }

  return <div className="mx-auto max-w-7xl space-y-8">
    <header className="flex flex-col gap-4 border-b border-vornix-border pb-6 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm text-vornix-accent">Customer offers</p>
        <h1 className="mt-2 font-display text-4xl font-medium tracking-[-0.035em] sm:text-5xl">Discount codes</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-vornix-text-secondary">Create auditable discounts for demo programmes. New codes start inactive and private. Activate a code to accept it at checkout, then choose separately whether to show it on the public website.</p>
      </div>
      <Button type="button" variant="outline" onClick={() => void loadCodes()} disabled={loading} className="min-h-11 self-start sm:self-auto">
        <RefreshCw className={`mr-2 h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />Refresh
      </Button>
    </header>

    {notice && <p className="flex items-start gap-2 border-l-2 border-vornix-success bg-vornix-success/5 px-4 py-3 text-sm leading-6 text-vornix-success" role="status"><Check className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{notice}</p>}
    {loadError && <p className="flex items-start gap-2 border-l-2 border-vornix-error bg-vornix-error/5 px-4 py-3 text-sm leading-6 text-vornix-error" role="alert"><AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />{loadError}</p>}

    <section className="grid grid-cols-3 border-l border-t border-vornix-border" aria-label="Discount-code totals">
      {[['Codes', summary.total], ['Active', summary.active], ['Recorded uses', summary.redeemed]].map(([label, value]) => <div key={label} className="border-b border-r border-vornix-border px-4 py-4 sm:px-5">
        <p className="text-xs text-vornix-text-tertiary">{label}</p><p className="mt-2 font-display text-3xl tabular-nums">{value}</p>
      </div>)}
    </section>

    <div className="grid min-w-0 gap-10 xl:grid-cols-[350px_minmax(0,1fr)]">
      <aside className="h-fit border-y border-vornix-border py-5 xl:sticky xl:top-8">
        <div className="flex items-start gap-3">
          <span className="grid h-9 w-9 place-items-center border border-vornix-border text-vornix-accent"><Tag className="h-4 w-4" aria-hidden="true" /></span>
          <div><h2 className="font-display text-2xl font-medium">Create a code</h2><p className="mt-1 text-sm text-vornix-text-secondary">Every new code starts inactive.</p></div>
        </div>
        <form className="mt-6 space-y-4" onSubmit={(event) => void createCode(event)}>
          <div className="space-y-2"><Label htmlFor="discount-code">Code</Label><Input id="discount-code" autoComplete="off" required minLength={3} maxLength={32} value={draft.code} onChange={(event) => setDraft({ ...draft, code: event.target.value })} placeholder="WELCOME10" /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label htmlFor="discount-kind">Offer type</Label><select id="discount-kind" className="h-10 w-full border border-vornix-border bg-vornix-background px-3 text-sm text-vornix-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent" value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as 'PERCENTAGE' | 'FIXED' })}><option value="PERCENTAGE">Percent</option><option value="FIXED">Fixed USD</option></select></div>
            <div className="space-y-2"><Label htmlFor="discount-value">{draft.kind === 'PERCENTAGE' ? 'Percent off' : 'USD off'}</Label><Input id="discount-value" type="number" min="0.01" max={draft.kind === 'PERCENTAGE' ? '100' : undefined} step="0.01" required value={draft.value} onChange={(event) => setDraft({ ...draft, value: event.target.value })} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="discount-category">Program category</Label><select id="discount-category" className="h-10 w-full border border-vornix-border bg-vornix-background px-3 text-sm text-vornix-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent" value={draft.productCategory} onChange={(event) => setDraft({ ...draft, productCategory: event.target.value as ProductCategory | '' })}><option value="">All categories</option>{Object.values(ProductCategory).map((category) => <option key={category} value={category}>{categoryNames[category]}</option>)}</select></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label htmlFor="discount-total-limit">Total uses</Label><Input id="discount-total-limit" type="number" min="1" step="1" value={draft.maxRedemptions} onChange={(event) => setDraft({ ...draft, maxRedemptions: event.target.value })} placeholder="Unlimited" /></div>
            <div className="space-y-2"><Label htmlFor="discount-customer-limit">Uses per customer</Label><Input id="discount-customer-limit" type="number" min="1" step="1" required value={draft.maxRedemptionsPerCustomer} onChange={(event) => setDraft({ ...draft, maxRedemptionsPerCustomer: event.target.value })} /></div>
          </div>
          <div className="space-y-2"><Label htmlFor="discount-starts">Starts at</Label><Input id="discount-starts" type="datetime-local" value={draft.startsAt} onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })} /></div>
          <div className="space-y-2"><Label htmlFor="discount-expires">Expires at</Label><Input id="discount-expires" type="datetime-local" value={draft.expiresAt} onChange={(event) => setDraft({ ...draft, expiresAt: event.target.value })} /></div>
          {formError && <p className="text-sm leading-5 text-vornix-error" role="alert">{formError}</p>}
          <Button type="submit" disabled={saving} className="min-h-11 w-full">{saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : <Plus className="mr-2 h-4 w-4" aria-hidden="true" />}{saving ? 'Creating…' : 'Create inactive code'}</Button>
        </form>
        <p className="mt-4 border-t border-vornix-border pt-4 text-xs leading-5 text-vornix-text-tertiary">A fixed offer is limited to the programme fee. Checkout reservations count toward the usage limit; failed or expired orders release their reservation.</p>
      </aside>

      <section className="min-w-0" aria-labelledby="code-list-title">
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-vornix-border pb-3"><div><h2 id="code-list-title" className="font-display text-2xl font-medium">Offer register</h2><p className="mt-1 text-sm text-vornix-text-secondary">Activation, limits and recorded customer uses</p></div><div className="flex items-center gap-3 text-xs"><button type="button" onClick={() => changeView('current')} aria-pressed={view === 'current'} className={view === 'current' ? 'font-semibold text-vornix-accent underline' : 'text-vornix-text-secondary underline'}>Current</button><button type="button" onClick={() => changeView('archived')} aria-pressed={view === 'archived'} className={view === 'archived' ? 'font-semibold text-vornix-accent underline' : 'text-vornix-text-secondary underline'}>Archived</button><span className="text-vornix-text-tertiary">{codes.length} shown</span></div></div>
        {loading && codes.length === 0 ? <p className="py-8 text-sm text-vornix-text-secondary" role="status">Loading discount codes…</p> : codes.length === 0 ? <div className="border-b border-vornix-border py-9"><h3 className="font-display text-xl">{view === 'archived' ? 'No archived codes' : 'No current codes'}</h3><p className="mt-2 max-w-lg text-sm leading-6 text-vornix-text-secondary">{view === 'archived' ? 'Used codes removed from the current register appear here with their order history.' : 'Create an offer on the left. It will appear here as inactive until an administrator turns it on.'}</p></div> : <div className="divide-y divide-vornix-border border-b border-vornix-border">
          {codes.map((code) => <article key={code.id} className="py-5">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2"><h3 className="font-mono text-lg font-semibold tracking-wide">{code.code}</h3><span className={`border px-2 py-0.5 text-[11px] font-semibold ${code.isActive ? 'border-vornix-success/40 text-vornix-success' : 'border-vornix-border-strong text-vornix-text-tertiary'}`}>{code.archivedAt ? 'Archived' : code.isActive ? 'Active' : 'Inactive'}</span><span className="border border-vornix-border px-2 py-0.5 text-[11px] text-vornix-text-secondary">{code.showPublicly && code.isActive && !code.archivedAt ? 'Public offer' : 'Private code'}</span></div>
                <p className="mt-1 text-sm text-vornix-text-secondary">{code.kind === 'PERCENTAGE' ? `${Number(code.value)}% off` : `$${Number(code.value).toFixed(2)} off`} · {code.productCategory ? categoryNames[code.productCategory] : 'All categories'}</p>
                <p className="mt-1 text-xs text-vornix-text-tertiary">{code.redeemedCount} / {code.maxRedemptions ?? '∞'} uses or active checkout reservations · {code.maxRedemptionsPerCustomer} per customer</p>
                <p className="mt-1 text-xs text-vornix-text-tertiary">Starts {dateLabel(code.startsAt)} · Expires {dateLabel(code.expiresAt)}</p>
              </div>
              {view === 'current' && <div className="flex shrink-0 flex-wrap gap-2"><Button type="button" variant={code.isActive ? 'outline' : 'default'} disabled={workingId === code.id} onClick={() => void setActive(code)} className="min-h-10">{workingId === code.id && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}{code.isActive ? 'Deactivate' : 'Activate'}</Button><Button type="button" variant="outline" disabled={workingId === code.id || !code.isActive} onClick={() => void setPublic(code)} className="min-h-10">{code.showPublicly ? 'Hide from website' : 'Show on website'}</Button><Button type="button" variant="outline" disabled={workingId === code.id} onClick={() => setConfirmingId(code.id)} className="min-h-10"><Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />Remove</Button></div>}
            </div>
            {confirmingId === code.id && <div className="mt-4 flex flex-wrap items-center gap-3 border-l-2 border-vornix-warning bg-vornix-warning/5 px-4 py-3 text-sm"><p className="flex-1 leading-6">{code.redeemedCount > 0 || code._count.redemptions > 0 ? 'This code has been used. Removing it will deactivate and archive it; existing orders and audit history stay intact.' : 'This code has no recorded uses and will be deleted permanently.'}</p><Button type="button" variant="outline" disabled={workingId === code.id} onClick={() => setConfirmingId('')}>Cancel</Button><Button type="button" disabled={workingId === code.id} onClick={() => void removeCode(code)}>{workingId === code.id ? 'Removing…' : 'Confirm remove'}</Button></div>}
            <DiscountRedemptionHistory codeId={code.id} total={code._count.redemptions} />
          </article>)}
        </div>}
      </section>
    </div>
  </div>;
}

function DiscountRedemptionHistory({ codeId, total }: { codeId: string; total: number }) {
  const [open, setOpen] = useState(false);
  const [redemptions, setRedemptions] = useState<DiscountRedemption[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const loadVersion = useRef(0);

  const load = useCallback(async (cursor?: string) => {
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    if (!cursor) { setRedemptions([]); setNextCursor(null); }
    try {
      const params = new URLSearchParams({ codeId });
      if (cursor) params.set('cursor', cursor);
      const response = await fetch(`/api/admin/discount-codes?${params}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (version !== loadVersion.current) return;
      if (!response.ok) throw new Error(result.error || 'Discount redemptions could not be loaded.');
      setRedemptions((current) => cursor ? Array.from(new Map([...current, ...result.redemptions].map((redemption: DiscountRedemption) => [redemption.id, redemption])).values()) : result.redemptions);
      setNextCursor(result.hasMore ? result.nextCursor : null);
    } catch (caught) {
      if (version === loadVersion.current) setError(caught instanceof Error ? caught.message : 'Discount redemptions could not be loaded.');
    } finally { if (version === loadVersion.current) setLoading(false); }
  }, [codeId]);

  useEffect(() => {
    if (open) void load();
    return () => { loadVersion.current += 1; };
  }, [open, load]);

  return <details className="mt-4 border-t border-vornix-border pt-3" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer text-sm text-vornix-text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-vornix-accent">Recorded uses and reservations ({total})</summary>
    {open && <div id={`redemptions-${codeId}`} aria-busy={loading}>
      {redemptions.length > 0 ? <ul className="mt-3 divide-y divide-vornix-border border-y border-vornix-border">{redemptions.map((redemption) => <li key={redemption.id} className="grid gap-2 py-3 text-sm sm:grid-cols-[1fr_auto] sm:items-center"><div className="min-w-0"><p className="break-words font-medium">{redemption.customer.name || redemption.customer.email}</p><p className="mt-0.5 break-words text-xs text-vornix-text-tertiary">{redemption.customer.email} · {dateLabel(redemption.redeemedAt)}</p></div><p className="text-sm tabular-nums text-vornix-text-secondary">{redemption.order.currency} {Number(redemption.baseAmount).toFixed(2)} − {Number(redemption.discountAmount).toFixed(2)} = {Number(redemption.finalAmount).toFixed(2)} <span className="text-xs">· {redemption.order.status === 'FULFILLED' || redemption.order.status === 'PAID' ? 'paid' : redemption.order.status === 'PENDING' ? 'reserved at checkout' : redemption.order.status.toLowerCase()}</span></p></li>)}</ul> : !loading && !error && <p className="py-4 text-sm text-vornix-text-tertiary">No customer has used this code.</p>}
      {error && <p className="py-3 text-sm text-vornix-error" role="alert">{error}</p>}
      <nav aria-label="Redemption history pagination" className="flex flex-wrap items-center justify-between gap-4 py-3">
        <p role="status" className="text-sm text-vornix-text-secondary">{loading ? redemptions.length ? 'Loading older uses…' : 'Loading recorded uses…' : `${redemptions.length} recorded uses loaded`}</p>
        {error ? <Button type="button" variant="outline" disabled={loading} onClick={() => void load(nextCursor ?? undefined)}>Retry</Button> : nextCursor && <Button type="button" variant="outline" aria-controls={`redemptions-${codeId}`} disabled={loading} onClick={() => void load(nextCursor)}>{loading ? 'Loading older uses…' : 'Load older uses'}</Button>}
      </nav>
    </div>}
  </details>;
}
