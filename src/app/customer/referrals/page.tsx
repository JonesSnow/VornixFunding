'use client';

import { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy, Gift, Users } from 'lucide-react';

type ReferralData = {
  referralCode: string; signupEnabled: boolean; signupCount: number;
  telegramEnabled: boolean; telegramTarget: number; telegramInviteLink: string | null; telegramJoinCount: number;
  rewards: Array<{ milestone: number; status: string; earnedAt: string; grantedAt: string | null }>;
};

export default function ReferralsPage() {
  const [data, setData] = useState<ReferralData | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [origin, setOrigin] = useState('');
  const [preparingInvite, setPreparingInvite] = useState(false);

  useEffect(() => {
    setOrigin(window.location.origin);
    void fetch('/api/customer/referrals', { credentials: 'include', cache: 'no-store' })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Referrals could not be loaded.');
        setData(body);
      })
      .catch((caught) => setError(caught instanceof Error ? caught.message : 'Referrals could not be loaded.'));
  }, []);

  const signupLink = data && origin ? `${origin}/public/register?ref=${data.referralCode}` : '';
  const localOrigin = /^https?:\/\/(localhost|127\.0\.0\.1)(:|$)/.test(origin);
  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(true); window.setTimeout(() => setCopied(false), 1800); }
    catch { setError('Copying was unavailable. Select and copy the link manually.'); }
  }
  async function prepareInvite() {
    setPreparingInvite(true); setError('');
    try {
      const response = await fetch('/api/customer/referrals/telegram-link', { method: 'POST' });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Invite could not be prepared.');
      setData((current) => current ? { ...current, telegramInviteLink: body.inviteLink } : current);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Invite could not be prepared.'); }
    finally { setPreparingInvite(false); }
  }

  return <div className="mx-auto max-w-6xl space-y-9 py-4 sm:py-8">
    <header className="vx-referral-hero border-b border-vornix-border pb-8">
      <span className="vx-referral-rings" aria-hidden="true"><i /><i /><i /></span>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-vornix-accent">Community / referrals</p>
      <h1 className="mt-3 font-display text-4xl font-semibold tracking-tight sm:text-5xl">Bring traders in.</h1>
      <p className="mt-3 max-w-2xl text-sm leading-7 text-vornix-text-secondary">Share a link. A website referral counts after the new trader verifies their email. No purchase is needed.</p>
    </header>
    {error && <p role="alert" className="border-l-2 border-vornix-error pl-4 text-vornix-error">{error}</p>}
    {!data && !error && <p role="status" className="py-12 text-vornix-text-secondary">Loading your referral workspace…</p>}
    {data && <>
      <section className="grid gap-6 border-y border-vornix-border py-8 lg:grid-cols-[1fr_14rem]">
        <div>
          <div className="flex items-center gap-3"><Users className="h-5 w-5 text-vornix-accent" aria-hidden="true" /><h2 className="font-display text-2xl">Website invitations</h2></div>
          <p className="mt-3 text-sm leading-6 text-vornix-text-secondary">Your personal registration link</p>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row"><code className="min-w-0 flex-1 break-all border border-vornix-border bg-vornix-surface px-4 py-3 text-sm">{signupLink}</code><button type="button" onClick={() => void copy(signupLink)} disabled={!signupLink || !data.signupEnabled} className="inline-flex min-h-12 items-center justify-center gap-2 border border-vornix-border px-4 text-sm font-semibold disabled:opacity-50">{copied ? <Check size={16} /> : <Copy size={16} />}{copied ? 'Copied' : 'Copy link'}</button></div>
          {!data.signupEnabled && <p className="mt-2 text-xs text-vornix-warning">New referral signups are paused by VORNIX.</p>}
          {localOrigin && <p className="mt-2 text-xs text-vornix-text-tertiary">This local address works only on this PC. Share the link after VORNIX has a public site address.</p>}
        </div>
        <div className="vx-referral-metric border-l-2 border-vornix-accent bg-vornix-surface p-5"><p className="text-xs uppercase tracking-widest text-vornix-text-tertiary">Verified signups</p><strong className="mt-3 block font-display text-5xl tabular-nums">{data.signupCount}</strong><p className="mt-2 text-xs leading-5 text-vornix-text-secondary">Email-verified accounts attributed to your link.</p></div>
      </section>
      <section className="grid gap-6 border-y border-vornix-border py-8 lg:grid-cols-[1fr_14rem]">
        <div><div className="flex items-center gap-3"><Gift className="h-5 w-5 text-vornix-accent" aria-hidden="true" /><h2 className="font-display text-2xl">Telegram community</h2></div>
          <p className="mt-3 max-w-xl text-sm leading-6 text-vornix-text-secondary">Bring {data.telegramTarget} unique people into the VORNIX Telegram community for eligibility for one 5K trading account. The bot must verify membership; visits and screenshots do not count.</p>
          {data.telegramEnabled && data.telegramInviteLink ? <div className="mt-5"><a href={data.telegramInviteLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 border-b border-vornix-accent text-sm font-semibold text-vornix-accent">Your Telegram invite <ArrowUpRight size={16} /></a><p className="mt-2 break-all text-xs text-vornix-text-tertiary">{data.telegramInviteLink}</p></div>
            : data.telegramEnabled ? <button type="button" onClick={() => void prepareInvite()} disabled={preparingInvite} className="mt-5 min-h-11 border border-vornix-accent px-4 text-sm font-semibold text-vornix-accent disabled:opacity-50">{preparingInvite ? 'Preparing…' : 'Create my Telegram invite'}</button>
            : <p className="mt-5 text-sm text-vornix-warning">Telegram invitations are being prepared. VORNIX will enable them after bot and group verification.</p>}
        </div>
        <div className="vx-referral-metric border-l-2 border-vornix-accent bg-vornix-surface p-5"><p className="text-xs uppercase tracking-widest text-vornix-text-tertiary">Verified members</p><strong className="mt-3 block font-display text-5xl tabular-nums">{data.telegramJoinCount}<span className="text-xl text-vornix-text-tertiary"> / {data.telegramTarget}</span></strong><div role="progressbar" aria-label="Telegram referral progress" aria-valuenow={Math.min(data.telegramJoinCount, data.telegramTarget)} aria-valuemin={0} aria-valuemax={data.telegramTarget} className="mt-4 h-1.5 bg-vornix-border"><span className="block h-full bg-vornix-accent" style={{ width: `${Math.min(100, data.telegramJoinCount / data.telegramTarget * 100)}%` }} /></div></div>
      </section>
      {data.rewards.length > 0 && <section><h2 className="font-display text-2xl">Community rewards</h2><ul className="mt-4 divide-y divide-vornix-border border-y border-vornix-border">{data.rewards.map((reward) => <li key={reward.milestone} className="flex items-center justify-between gap-4 py-4 text-sm"><span>{reward.milestone} verified Telegram members · 5K trading account</span><strong className="text-vornix-accent">{reward.status === 'GRANTED' ? 'Granted' : reward.status === 'ON_HOLD' ? 'More active members needed' : reward.status === 'REJECTED' ? 'Not approved' : 'Awaiting review'}</strong></li>)}</ul></section>}
    </>}
  </div>;
}
