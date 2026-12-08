'use client';

import { useEffect, useState } from 'react';

type Announcement = { id: string; title: string; body: string; ctaLabel: string | null; ctaHref: string | null; audience: 'ALL' | 'CUSTOMER'; isPublished: boolean; startsAt: string | null; endsAt: string | null; priority: number };
type Form = Omit<Announcement, 'id'> & { id?: string };
const empty: Form = { title: '', body: '', ctaLabel: '', ctaHref: '', audience: 'ALL', isPublished: false, startsAt: null, endsAt: null, priority: 0 };

export function AnnouncementManager() {
  const [items, setItems] = useState<Announcement[]>([]);
  const [form, setForm] = useState<Form>(empty);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  async function load() {
    const response = await fetch('/api/admin/announcements', { cache: 'no-store' });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || 'Could not load announcements.');
    setItems(body.announcements);
  }
  useEffect(() => { void load().catch((cause) => setError(cause.message)); }, []);
  async function save(event: React.FormEvent) {
    event.preventDefault(); setSaving(true); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/announcements', { method: form.id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not save announcement.');
      setForm(empty); setMessage('Announcement saved.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not save announcement.'); }
    finally { setSaving(false); }
  }
  async function toggle(item: Announcement) {
    setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/announcements', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...item, isPublished: !item.isPublished }) });
      const body = await response.json(); if (!response.ok) throw new Error(body.error || 'Could not update announcement.');
      setMessage(item.isPublished ? 'Announcement unpublished.' : 'Announcement published.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not update announcement.'); }
  }
  const field = 'w-full border border-vornix-border bg-vornix-surface px-4 py-3 text-sm text-vornix-text-primary outline-none focus:border-vornix-accent';
  return <div className="mx-auto max-w-6xl space-y-9">
    <header className="border-b border-vornix-border pb-7"><p className="text-xs font-semibold uppercase tracking-[0.18em] text-vornix-accent">Communications / broadcast</p><h1 className="mt-3 font-display text-4xl">Announcements</h1><p className="mt-2 text-sm text-vornix-text-secondary">Publish offers, referral news and platform updates across the website.</p></header>
    {error && <p role="alert" className="border-l-2 border-red-500 pl-4 text-red-300">{error}</p>}{message && <p role="status" className="border-l-2 border-vornix-accent pl-4">{message}</p>}
    <form onSubmit={(event) => void save(event)} className="grid gap-5 border border-vornix-border bg-vornix-bg-secondary p-5 sm:p-7 lg:grid-cols-2">
      <div className="lg:col-span-2"><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-title">Headline</label><input id="announcement-title" className={field} maxLength={100} required value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></div>
      <div className="lg:col-span-2"><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-body">Message</label><textarea id="announcement-body" className={`${field} min-h-28`} maxLength={600} required value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} /></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-cta">Button label (optional)</label><input id="announcement-cta" className={field} maxLength={40} value={form.ctaLabel ?? ''} onChange={(event) => setForm({ ...form, ctaLabel: event.target.value })} /></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-href">Internal page (optional)</label><input id="announcement-href" className={field} placeholder="/public/products" maxLength={200} value={form.ctaHref ?? ''} onChange={(event) => setForm({ ...form, ctaHref: event.target.value })} /></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-audience">Audience</label><select id="announcement-audience" className={field} value={form.audience} onChange={(event) => setForm({ ...form, audience: event.target.value as Form['audience'] })}><option value="ALL">Public and traders</option><option value="CUSTOMER">Signed-in traders only</option></select></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-priority">Priority (0–100)</label><input id="announcement-priority" className={field} type="number" min="0" max="100" value={form.priority} onChange={(event) => setForm({ ...form, priority: Number(event.target.value) })} /></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-start">Starts at (optional)</label><input id="announcement-start" className={field} type="datetime-local" value={form.startsAt ? form.startsAt.slice(0, 16) : ''} onChange={(event) => setForm({ ...form, startsAt: event.target.value ? new Date(event.target.value).toISOString() : null })} /></div>
      <div><label className="mb-2 block text-xs uppercase tracking-widest" htmlFor="announcement-end">Ends at (optional)</label><input id="announcement-end" className={field} type="datetime-local" value={form.endsAt ? form.endsAt.slice(0, 16) : ''} onChange={(event) => setForm({ ...form, endsAt: event.target.value ? new Date(event.target.value).toISOString() : null })} /></div>
      <div className="flex flex-wrap items-center gap-4 lg:col-span-2"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isPublished} onChange={(event) => setForm({ ...form, isPublished: event.target.checked })} />Publish now or at scheduled start</label><button disabled={saving} className="min-h-11 bg-vornix-accent px-6 font-semibold text-black disabled:opacity-50">{saving ? 'Saving…' : form.id ? 'Save changes' : 'Create announcement'}</button>{form.id && <button type="button" onClick={() => setForm(empty)} className="text-sm underline">Cancel editing</button>}</div>
    </form>
    <section><h2 className="font-display text-2xl">Broadcast history</h2><div className="mt-4 divide-y divide-vornix-border border-y border-vornix-border">{items.length ? items.map((item) => <article key={item.id} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between"><div><p className="text-xs uppercase tracking-widest text-vornix-accent">{item.isPublished ? 'Published' : 'Draft'} · {item.audience === 'ALL' ? 'Everyone' : 'Traders'}</p><h3 className="mt-2 font-display text-xl">{item.title}</h3><p className="mt-1 max-w-2xl text-sm leading-6 text-vornix-text-secondary">{item.body}</p></div><div className="flex shrink-0 gap-3"><button type="button" onClick={() => setForm(item)} className="text-sm underline">Edit</button><button type="button" onClick={() => void toggle(item)} className="text-sm font-semibold text-vornix-accent">{item.isPublished ? 'Unpublish' : 'Publish'}</button></div></article>) : <p className="py-7 text-sm text-vornix-text-secondary">No announcements yet.</p>}</div></section>
  </div>;
}
