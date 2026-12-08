'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { AlertCircle, LifeBuoy, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SupportConversation } from '@/components/support/SupportConversation';

type Ticket = { id: string; subject: string; description: string; status: string; priority: string; createdAt: string; updatedAt: string; resolvedAt: string | null };

export default function CustomerSupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/customer/support', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Support requests could not be loaded.');
      setTickets(result.tickets);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Support requests could not be loaded.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    const orderId = new URLSearchParams(window.location.search).get('orderId');
    if (!orderId || !/^[a-zA-Z0-9_-]{6,100}$/.test(orderId)) return;
    setSubject(`Payment help · Order ${orderId}`);
    setDescription(`I need help with payment order ${orderId}.`);
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/customer/support', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify({ subject, description }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Support request could not be sent.');
      setSubject(''); setDescription(''); setNotice('Your support request was saved.');
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Support request could not be sent.');
    } finally { setSubmitting(false); }
  }

  return <div className="mx-auto max-w-5xl space-y-10 py-5 sm:py-8">
    <header className="border-b border-vornix-border pb-10">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Help</p>
      <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Support</h1>
      <p className="mt-4 max-w-2xl leading-8 text-vornix-text-secondary">Send a request to the VORNIX operations team and follow its status here.</p>
    </header>

    <section className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
      <div>
        <div className="flex items-center gap-3"><LifeBuoy className="h-5 w-5 text-vornix-accent" aria-hidden="true" /><h2 className="font-display text-3xl font-medium">New request</h2></div>
        <p className="mt-4 max-w-sm text-sm leading-7 text-vornix-text-secondary">Include the evaluation ID if your question is about a specific account. Never include passwords or wallet details.</p>
      </div>
      <form className="space-y-5" onSubmit={submit}>
        <div className="space-y-2">
          <label className="block text-sm font-medium" htmlFor="support-subject">Subject</label>
          <input id="support-subject" required minLength={5} maxLength={120} value={subject} onChange={(event) => setSubject(event.target.value)} className="h-12 w-full rounded-lg border border-vornix-border bg-vornix-surface px-3 py-2 text-sm font-normal transition-colors focus:border-vornix-accent focus:ring-2 focus:ring-vornix-accent/40 focus:ring-offset-2 focus:ring-offset-vornix-bg" />
        </div>
        <div className="space-y-2">
          <label className="block text-sm font-medium" htmlFor="support-description">What do you need help with?</label>
          <textarea id="support-description" required minLength={10} maxLength={4000} rows={6} value={description} onChange={(event) => setDescription(event.target.value)} className="w-full resize-y rounded-lg border border-vornix-border bg-vornix-surface p-3 font-normal transition-colors focus:border-vornix-accent focus:ring-2 focus:ring-vornix-accent/40 focus:ring-offset-2 focus:ring-offset-vornix-bg" />
        </div>
        {error && <p className="flex items-center gap-2 text-sm text-vornix-error" role="alert"><AlertCircle className="h-4 w-4" aria-hidden="true" />{error}</p>}
        {notice && <p className="text-sm text-vornix-success" role="status">{notice}</p>}
        <Button type="submit" disabled={submitting} className="min-h-12 w-full rounded-lg"><Send className="mr-2 h-4 w-4" aria-hidden="true" />{submitting ? 'Sending…' : 'Send request'}</Button>
      </form>
    </section>

    <section aria-labelledby="requests-heading">
      <div className="mb-6 flex items-center gap-3"><h2 id="requests-heading" className="font-display text-3xl font-medium">Your requests</h2><span className="text-xs text-vornix-text-tertiary">{tickets.length}</span></div>
      {loading ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-text-secondary" role="status">Loading requests…</p> : error && !tickets.length ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-error" role="alert">{error}</p> : tickets.length === 0 ? <p className="border-y border-vornix-border py-10 text-sm text-vornix-text-secondary">No support requests yet.</p> : <div className="divide-y divide-vornix-border border-y border-vornix-border">{tickets.map((ticket) => <article key={ticket.id} className="grid gap-4 py-6 sm:grid-cols-[1fr_auto] sm:items-start"><div><h3 className="font-medium">{ticket.subject}</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-vornix-text-secondary">{ticket.description}</p><p className="mt-2 text-xs text-vornix-text-tertiary">Submitted {new Date(ticket.createdAt).toLocaleString()}</p><SupportConversation ticketId={ticket.id} status={ticket.status} onReply={(status) => setTickets((current) => current.map((item) => item.id === ticket.id ? { ...item, status } : item))} /></div><p className="text-xs capitalize text-vornix-text-secondary">{ticket.status.toLowerCase().replace('_',' ')} · {ticket.priority.toLowerCase()} priority</p></article>)}</div>}
    </section>
  </div>;
}
