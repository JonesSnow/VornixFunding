'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Check, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SupportConversation } from '@/components/support/SupportConversation';

type Ticket = { id: string; subject: string; description: string; status: string; priority: string; createdAt: string; updatedAt: string; customer: { id: string; name: string | null; email: string } };

export default function AdminSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [priorityFilter, setPriorityFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const loadVersion = useRef(0);

  const load = useCallback(async (cursor?: string) => {
    const version = ++loadVersion.current;
    setLoading(true); setError('');
    if (!cursor) { setTickets([]); setNextCursor(null); }
    try {
      const params = new URLSearchParams();
      if (cursor) params.set('cursor', cursor);
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (priorityFilter !== 'ALL') params.set('priority', priorityFilter);
      const response = await fetch(`/api/admin/support?${params}`, { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (version !== loadVersion.current) return;
      if (!response.ok) throw new Error(result.error || 'Support requests could not be loaded.');
      setTickets((current) => cursor ? Array.from(new Map([...current, ...result.tickets].map((ticket: Ticket) => [ticket.id, ticket])).values()) : result.tickets);
      setNextCursor(result.hasMore ? result.nextCursor : null);
    } catch (caught) { if (version === loadVersion.current) setError(caught instanceof Error ? caught.message : 'Support requests could not be loaded.'); }
    finally { if (version === loadVersion.current) setLoading(false); }
  }, [statusFilter, priorityFilter]);

  useEffect(() => { void load(); return () => { loadVersion.current += 1; }; }, [load]);

  async function updateTicket(ticketId: string, update: { status?: string; priority?: string }) {
    setError('');
    try {
      const response = await fetch('/api/admin/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ ticketId, ...update }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Support request could not be updated.');
      await load();
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Support request could not be updated.'); }
  }

  const visible = tickets.filter((ticket) => `${ticket.subject} ${ticket.description} ${ticket.customer.name ?? ''} ${ticket.customer.email}`.toLowerCase().includes(search.toLowerCase()));

  return <div className="mx-auto max-w-6xl space-y-10 py-3 sm:py-6">
    <header className="border-b border-vornix-border pb-10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Operations</p>
      <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Support requests</h1>
      <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Customer requests stored in the local database.</p>
    </header>
    <div className="grid gap-4 mb-8 sm:grid-cols-[1fr_auto_auto]">
      <label className="relative">
        <span className="sr-only">Search loaded requests</span>
        <Search className="absolute left-3 top-3 h-4 w-4 text-vornix-text-tertiary" aria-hidden="true" />
        <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search loaded requests" className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface pl-9 pr-3 text-sm" />
      </label>
      <label>
        <span className="sr-only">Filter by status</span>
        <select aria-label="Filter by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm">
          <option value="ALL">All statuses</option>
          {['OPEN','IN_PROGRESS','RESOLVED','CLOSED'].map((status) => <option key={status} value={status}>{status.toLowerCase().replace('_',' ')}</option>)}
        </select>
      </label>
      <label>
        <span className="sr-only">Filter by priority</span>
        <select aria-label="Filter by priority" value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value)} className="h-11 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 text-sm">
          <option value="ALL">All priorities</option>
          {['LOW','NORMAL','HIGH','CRITICAL'].map((priority) => <option key={priority} value={priority}>{priority.toLowerCase()}</option>)}
        </select>
      </label>
    </div>
    <section id="support-history" className="border-y border-vornix-border" aria-label="Support requests" aria-busy={loading}>
      {loading && !tickets.length ? <p className="py-10 text-sm text-vornix-text-secondary" role="status">Loading support requests…</p> : error && !tickets.length ? <p className="flex items-center gap-2 py-10 text-sm text-vornix-error" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p> : visible.length === 0 ? <p className="py-10 text-sm text-vornix-text-secondary">No loaded requests match these filters.</p> : <div className="divide-y divide-vornix-border">{visible.map((ticket) => <article key={ticket.id} className="grid gap-5 py-8 lg:grid-cols-[1fr_1.3fr_0.7fr_auto] lg:items-start">
        <div>
          <p className="font-semibold">{ticket.subject}</p>
          <p className="mt-1 break-all text-xs text-vornix-text-tertiary">{ticket.customer.name || ticket.customer.email}</p>
          <p className="mt-1 text-xs text-vornix-text-tertiary">{new Date(ticket.createdAt).toLocaleString()} · {ticket.priority.toLowerCase()} priority</p>
        </div>
        <div>
          <p className="whitespace-pre-wrap text-sm leading-7 text-vornix-text-secondary">{ticket.description}</p>
          <SupportConversation ticketId={ticket.id} status={ticket.status} onReply={(status) => setTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status } : item))} />
        </div>
        <p className="text-sm capitalize">{ticket.status.toLowerCase().replace('_',' ')}</p>
        <div className="flex flex-wrap items-center gap-3">
          <label><span className="sr-only">Priority for {ticket.subject}</span><select value={ticket.priority} onChange={(event) => void updateTicket(ticket.id, { priority: event.target.value })} className="h-9 rounded-md border border-vornix-border bg-vornix-surface px-2 text-xs"><option value="LOW">Low</option><option value="NORMAL">Normal</option><option value="HIGH">High</option><option value="CRITICAL">Critical</option></select></label>
          {ticket.status === 'OPEN' && <Button size="sm" variant="outline" onClick={() => void updateTicket(ticket.id, { status: 'IN_PROGRESS' })}>Start review</Button>}
          {ticket.status === 'IN_PROGRESS' && <Button size="sm" onClick={() => void updateTicket(ticket.id, { status: 'RESOLVED' })}><Check className="mr-1 h-4 w-4" aria-hidden="true" />Resolve</Button>}
          {ticket.status === 'RESOLVED' && <Button size="sm" variant="outline" onClick={() => void updateTicket(ticket.id, { status: 'CLOSED' })}>Close request</Button>}
          {ticket.status === 'CLOSED' && <Button size="sm" variant="outline" onClick={() => void updateTicket(ticket.id, { status: 'OPEN' })}>Reopen</Button>}
        </div>
      </article>)}</div>}
    </section>
    {error && tickets.length > 0 && <p className="text-sm text-vornix-error" role="alert">{error}</p>}
    <nav aria-label="Support history pagination" className="flex flex-wrap items-center justify-between gap-4">
      <p role="status" className="text-sm text-vornix-text-secondary">{loading && tickets.length > 0 ? 'Loading older requests…' : `${tickets.length} requests loaded`}</p>
      {error ? <Button type="button" variant="outline" disabled={loading} onClick={() => void load(nextCursor ?? undefined)}>Retry</Button> : nextCursor && <Button type="button" variant="outline" aria-controls="support-history" disabled={loading} onClick={() => void load(nextCursor)}>{loading ? 'Loading older requests…' : 'Load older requests'}</Button>}
    </nav>
  </div>;
}
