'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, Bell, Check, CheckCircle2, Gift, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

type Notification = { id: string; type: string; title: string; content: string; read: boolean; createdAt: string };
const iconFor = (type: string) => type === 'EVALUATION_PASSED' || type === 'PAYMENT_CONFIRMED' ? CheckCircle2 : type.startsWith('REWARD') ? Gift : type === 'VIOLATION_DETECTED' || type === 'EVALUATION_FAILED' || type === 'PAYMENT_REVIEW' ? AlertCircle : Bell;
const linkFor = (type: string) => {
  if (type.startsWith('PAYMENT')) return '/customer/payments';
  if (type === 'ACCOUNT_ASSIGNED') return '/customer/account';
  if (type === 'SUPPORT_UPDATED') return '/customer/support';
  if (type.startsWith('REWARD')) return '/customer/rewards';
  if (type.startsWith('EVALUATION') || type === 'VIOLATION_DETECTED') return '/customer/evaluations';
  return null;
};

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const unread = notifications.filter((item) => !item.read).length;

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await fetch('/api/customer/notifications', { credentials: 'include', cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Notifications could not be loaded.');
      setNotifications(result.notifications);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Notifications could not be loaded.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function markRead(notificationId?: string) {
    setSaving(true); setError('');
    try {
      const response = await fetch('/api/customer/notifications', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, credentials: 'include', body: JSON.stringify(notificationId ? { notificationId } : { markAllRead: true }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Notification status could not be updated.');
      setNotifications((current) => current.map((item) => notificationId ? item.id === notificationId ? { ...item, read: true } : item : { ...item, read: true }));
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Notification status could not be updated.'); }
    finally { setSaving(false); }
  }

  return <div className="mx-auto max-w-5xl space-y-9 py-5 sm:py-8">
    <header className="flex flex-col gap-7 border-b border-vornix-border pb-10 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-vornix-accent">Account updates</p>
        <h1 className="mt-3 font-display text-5xl font-medium tracking-tight">Notifications</h1>
        <p className="mt-4 max-w-xl leading-8 text-vornix-text-secondary">Updates stored for your VORNIX account.</p>
      </div>
      <div className="flex gap-3">
        <Button variant="outline" onClick={() => void load()} disabled={loading} className="min-h-12 px-5"><RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />Refresh</Button>
        <Button variant="outline" onClick={() => void markRead()} disabled={saving || unread === 0} className="min-h-12 px-5"><Check className="mr-2 h-4 w-4" aria-hidden="true" />Mark all read ({unread})</Button>
      </div>
    </header>
    {error && <p className="text-sm text-vornix-error" role="alert">{error}</p>}
    <section aria-label="Notification list" className="border-y border-vornix-border">
      {loading ? <p className="py-10 text-sm text-vornix-text-secondary" role="status">Loading notifications…</p> : notifications.length === 0 ? <div className="py-12"><h2 className="font-medium">No notifications yet.</h2><p className="mt-3 text-sm text-vornix-text-secondary">Updates will appear here when records are created for your account.</p></div> : <div className="divide-y divide-vornix-border">{notifications.map((item) => {
        const Icon = iconFor(item.type); const href = linkFor(item.type);
        return <article key={item.id} className="flex items-start gap-4 py-7"><Icon className={`mt-0.5 h-5 w-5 shrink-0 ${item.read ? 'text-vornix-text-tertiary' : 'text-vornix-accent'}`} aria-hidden="true" /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h2 className="font-medium">{item.title}</h2>{!item.read && <span className="text-[10px] font-semibold uppercase tracking-wide text-vornix-accent">New</span>}</div><p className="mt-2 max-w-3xl text-sm leading-7 text-vornix-text-secondary">{item.content}</p><p className="mt-3 text-xs text-vornix-text-tertiary">{new Date(item.createdAt).toLocaleString()}</p>{href && <Link className="mt-3 inline-block text-sm font-semibold text-vornix-accent hover:underline" href={href}>View related record</Link>}</div>{!item.read && <Button variant="ghost" size="sm" onClick={() => void markRead(item.id)} disabled={saving}>Mark read</Button>}</article>;
      })}</div>}
    </section>
  </div>;
}
