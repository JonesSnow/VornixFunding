'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, RefreshCw, Send, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';

type EmailEntry = {
  id: string;
  recipientEmail: string;
  subject: string;
  status: 'PENDING' | 'SENDING' | 'SENT' | 'FAILED';
  attempts: number;
  nextAttemptAt: string;
  sentAt: string | null;
  lastError: string | null;
  createdAt: string;
};

function formatDate(value: string | null) {
  if (!value) return '—';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

function StatusMark({ status }: { status: EmailEntry['status'] }) {
  const styles = {
    PENDING: 'border-vornix-warning/30 bg-vornix-warning/10 text-vornix-warning',
    SENDING: 'border-vornix-info/30 bg-vornix-info/10 text-vornix-info',
    SENT: 'border-vornix-success/30 bg-vornix-success/10 text-vornix-success',
    FAILED: 'border-vornix-error/30 bg-vornix-error/10 text-vornix-error',
  };
  return <span className={`inline-flex items-center gap-2 border px-2.5 py-1 text-xs font-semibold ${styles[status]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{status.toLowerCase()}</span>;
}

export default function AdminEmailPage() {
  const [entries, setEntries] = useState<EmailEntry[]>([]);
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [loading, setLoading] = useState(true);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/email-outbox', { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Email delivery records could not be loaded.');
      setEntries(result.entries ?? []);
      setEmailConfigured(Boolean(result.emailConfigured));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Email delivery records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function run(action: 'deliver-pending' | 'retry', emailId?: string) {
    setWorking(true);
    setError('');
    setNotice('');
    try {
      const response = await fetch('/api/admin/email-outbox', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...(emailId ? { emailId } : {}) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'The email queue could not be processed.');
      if (action === 'deliver-pending') {
        setNotice(`${result.delivery.sent} sent · ${result.delivery.pending} waiting · ${result.delivery.skipped} skipped`);
      } else {
        setNotice(result.delivery === 'sent' ? 'The email was sent.' : 'The email remains queued for retry.');
      }
      await load();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'The email queue could not be processed.');
    } finally {
      setWorking(false);
    }
  }

  const counts = entries.reduce((result, entry) => {
    result[entry.status] += 1;
    return result;
  }, { PENDING: 0, SENDING: 0, SENT: 0, FAILED: 0 });

  return <div className="mx-auto max-w-7xl space-y-10 py-3 sm:py-6">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Customer care</p>
        <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Email delivery</h1>
        <p className="mt-5 max-w-2xl leading-8 text-vornix-text-secondary">Review customer notices and securely retry messages that could not be delivered.</p>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="button" variant="outline" onClick={() => void load()} disabled={loading || working} className="min-h-11 px-5"><RefreshCw className="h-4 w-4" aria-hidden="true" />Refresh</Button>
        <Button type="button" onClick={() => void run('deliver-pending')} disabled={!emailConfigured || loading || working} className="min-h-11 px-5"><Send className="h-4 w-4" aria-hidden="true" />{working ? 'Processing…' : 'Send due emails'}</Button>
      </div>
    </header>

    {!emailConfigured && <div role="status" className="flex gap-3 rounded-lg border border-vornix-warning/30 bg-vornix-warning/10 p-6 text-sm leading-7 text-vornix-warning"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><p>Email delivery is not configured. Messages are safely queued; add the Gmail SMTP settings to the local environment before sending.</p></div>}
    {error && <div role="alert" className="flex gap-3 rounded-lg border border-vornix-error/30 bg-vornix-error/10 p-6 text-sm leading-7 text-vornix-error"><XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{error}</span></div>}
    {notice && <div role="status" className="flex gap-3 rounded-lg border border-vornix-success/30 bg-vornix-success/10 p-6 text-sm leading-7 text-vornix-success"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /><span>{notice}</span></div>}

    <section className="grid grid-cols-2 border-b border-l border-vornix-border sm:grid-cols-4" aria-label="Email delivery totals">
      {([['Pending', counts.PENDING], ['Sending', counts.SENDING], ['Sent', counts.SENT], ['Failed', counts.FAILED]] as const).map(([label, count]) => <div key={label} className="border-r border-t border-vornix-border p-6 sm:p-7"><p className="text-[10px] font-semibold uppercase tracking-wide text-vornix-text-tertiary">{label}</p><p className="mt-2 font-display text-3xl font-semibold tabular-nums">{count}</p></div>)}
    </section>

    <section className="border-y border-vornix-border" aria-label="Recent customer emails">
      <div className="flex items-center gap-3 border-b border-vornix-border py-6"><Mail className="h-4 w-4 text-vornix-accent" aria-hidden="true" /><h2 className="font-display text-xl">Recent messages</h2><span className="ml-auto text-xs text-vornix-text-tertiary">Latest 100</span></div>
      {loading ? <p role="status" className="py-10 text-sm text-vornix-text-secondary">Loading email history…</p> : entries.length === 0 ? <div className="py-12 text-center"><Mail className="mx-auto h-6 w-6 text-vornix-text-tertiary" aria-hidden="true" /><p className="mt-3 text-sm text-vornix-text-secondary">No customer emails have been queued yet.</p></div> : <div className="divide-y divide-vornix-border">
        {entries.map((entry) => <article key={entry.id} className="grid gap-4 py-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
          <div className="min-w-0"><div className="flex flex-wrap items-center gap-3"><StatusMark status={entry.status} /><p className="truncate text-sm font-medium text-vornix-text-primary">{entry.subject}</p></div><p className="mt-2 break-all text-xs text-vornix-text-secondary">{entry.recipientEmail}</p><p className="mt-1 text-xs text-vornix-text-tertiary">Queued {formatDate(entry.createdAt)}{entry.sentAt ? ` · Sent ${formatDate(entry.sentAt)}` : ''}{entry.attempts ? ` · ${entry.attempts} attempt${entry.attempts === 1 ? '' : 's'}` : ''}</p>{entry.lastError && <p className="mt-1 text-xs text-vornix-error">Previous delivery failed. Details are withheld to protect message content.</p>}</div>
          {entry.status === 'FAILED' && <Button type="button" variant="outline" disabled={!emailConfigured || working} onClick={() => void run('retry', entry.id)}>Retry email</Button>}
        </article>)}
      </div>}
    </section>
  </div>;
}
