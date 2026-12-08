'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';

type Message = { id: string; authorRole: string; body: string; createdAt: string };

export function SupportConversation({ ticketId, status, onReply }: { ticketId: string; status: string; onReply: (status: string) => void }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true); setError('');
    try {
      const response = await fetch(`/api/support/${encodeURIComponent(ticketId)}/messages`, { cache: 'no-store' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Conversation could not be loaded.');
      setMessages(result.messages);
      setOpen(true);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Conversation could not be loaded.'); }
    finally { setLoading(false); }
  }

  async function send() {
    setSaving(true); setError('');
    try {
      const response = await fetch(`/api/support/${encodeURIComponent(ticketId)}/messages`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: draft }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Reply could not be saved.');
      setDraft('');
      setMessages((current) => [...current, result.message]);
      onReply(result.status);
    } catch (caught) { setError(caught instanceof Error ? caught.message : 'Reply could not be saved.'); }
    finally { setSaving(false); }
  }

  return <div className="mt-4 border-t border-vornix-border pt-4">
    <Button type="button" size="sm" variant="outline" onClick={() => open ? setOpen(false) : void load()} disabled={loading}>{open ? 'Hide conversation' : loading ? 'Loading…' : 'View conversation'}</Button>
    {error && <p className="mt-3 text-sm text-vornix-error" role="alert">{error}</p>}
    {open && <div className="mt-4 space-y-4">
      {messages.length === 0 ? <p className="text-sm text-vornix-text-secondary">No replies yet.</p> : <ol className="space-y-3">{messages.map((message) => <li key={message.id} className="border-l-2 border-vornix-border pl-4 text-sm">
        <p className="font-semibold">{message.authorRole === 'CUSTOMER' ? 'Customer' : 'VORNIX support'} <span className="ml-2 font-normal text-vornix-text-tertiary">{new Date(message.createdAt).toLocaleString()}</span></p>
        <p className="mt-1 whitespace-pre-wrap break-words leading-6 text-vornix-text-secondary">{message.body}</p>
      </li>)}</ol>}
      {status === 'CLOSED' ? <p className="text-sm text-vornix-text-secondary">This request is closed. Open a new request if you need more help.</p> : <div className="space-y-2">
        <label htmlFor={`support-reply-${ticketId}`} className="block text-sm font-medium">Write a reply</label>
        <textarea id={`support-reply-${ticketId}`} value={draft} onChange={(event) => setDraft(event.target.value)} minLength={2} maxLength={4000} rows={3} className="w-full resize-y border border-vornix-border bg-vornix-surface p-3 text-sm" />
        <Button type="button" size="sm" onClick={() => void send()} disabled={saving || draft.trim().length < 2}>{saving ? 'Sending…' : 'Send reply'}</Button>
      </div>}
    </div>}
  </div>;
}
