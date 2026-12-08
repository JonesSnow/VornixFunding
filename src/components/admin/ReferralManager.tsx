'use client';

import { useEffect, useRef, useState } from 'react';

type Campaign = { signupEnabled: boolean; telegramEnabled: boolean; telegramTarget: number; telegramChatId: string | null; rewardProductId: string | null };
type RewardOrder = { id: string; status: string; evaluationId: string | null };
type Referrer = { id: string; name: string | null; email: string; websiteCount: number; communityCount: number; joinedAt: string; rewardStatus: string | null; rewardId: string | null };
type MilestoneStat = { milestone: number; websiteUsers: number; communityUsers: number };

type Data = {
  campaign: Campaign;
  referrals: number;
  recentSignups: Array<{ id: string; email: string; name: string | null; createdAt: string; referredBy: { email: string; name: string | null } | null }>;
  invites: number;
  joins: number;
  botConfigured: boolean;
  products: Array<{ id: string; name: string; isPublished: boolean }>;
  rewards: Array<{ id: string; milestone: number; status: string; source: string | null; earnedAt: string; grantedOrderId: string | null; order: RewardOrder | null; owner: { email: string; name: string | null } }>;
  referrers: Referrer[];
  milestoneHistogram: MilestoneStat[];
  target: number;
};

export function ReferralManager() {
  const [data, setData] = useState<Data | null>(null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState('');
  const [busyRewardId, setBusyRewardId] = useState<string | null>(null);
  const pendingDecision = useRef(false);

  useEffect(() => {
    void fetch('/api/admin/referrals', { cache: 'no-store' }).then(async (r) => {
      const v = await r.json();
      if (!r.ok) throw new Error(v.error);
      setData(v);
      setCampaign(v.campaign);
    }).catch((e) => setError(e instanceof Error ? e.message : 'Referrals could not be loaded.'));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!campaign) return;
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/referrals', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(campaign) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not save settings.');
      setCampaign(body.campaign);
      setMessage('Referral settings saved.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function review(rewardId: string, decision: 'ELIGIBLE' | 'REJECTED' | 'GRANT') {
    if (pendingDecision.current) return;
    pendingDecision.current = true;
    setBusyRewardId(rewardId);
    const reason = decision === 'REJECTED' ? reviewReason : '';
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/referrals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(decision === 'GRANT' ? { rewardId, action: 'GRANT' } : { rewardId, status: decision, reason }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || 'Could not save review.');
      setData((current) =>
        current
          ? {
              ...current,
              rewards: current.rewards.map((reward) =>
                reward.id === rewardId ? { ...reward, ...body.reward, ...(body.order ? { order: body.order } : {}) } : reward
              ),
            }
          : current
      );
      setMessage(
        decision === 'GRANT'
          ? body.order?.status === 'FULFILLED'
            ? 'Reward order recorded. Open the evaluation for account and activation status.'
            : 'Reward order recorded at no charge. Account preparation remains queued; retries reuse this order.'
          : 'Reward review saved.'
      );
      setReviewingId(null);
      setReviewReason('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save review.');
    } finally {
      pendingDecision.current = false;
      setBusyRewardId(null);
    }
  }

  const field = 'w-full border border-vornix-border bg-vornix-surface px-4 py-3 text-sm outline-none focus:border-vornix-accent';

  return (
    <div className="mx-auto max-w-6xl space-y-9">
      <header className="border-b border-vornix-border pb-7">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-vornix-accent">Growth / referrals</p>
        <h1 className="mt-3 font-display text-4xl">Referrals</h1>
            <p className="mt-2 text-sm text-vornix-text-secondary">See each person’s verified website referrals and community joins, then approve qualifying 5K rewards.</p>
      </header>
      {error && <p role="alert" className="border-l-2 border-red-500 pl-4 text-red-300">{error}</p>}
      {message && <p role="status" className="border-l-2 border-vornix-accent pl-4">{message}</p>}

      {data && campaign && (
        <>
          <div className="grid gap-px border border-vornix-border bg-vornix-border sm:grid-cols-4">
            {[
              ['Total website referrals', data.referrals],
              ['Active referrers', data.referrers.length],
              ['Personal Telegram links', data.invites],
              ['Active verified joins', data.joins],
            ].map(([label, value]) => (
              <div key={label} className="bg-vornix-bg-secondary p-6">
                <p className="text-xs uppercase tracking-widest text-vornix-text-tertiary">{label}</p>
                <strong className="mt-3 block font-display text-4xl tabular-nums">{value}</strong>
              </div>
            ))}
          </div>

          <section>
            <h2 className="font-display text-2xl">Referral progress</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-vornix-text-secondary">Website sign-ups and Telegram group joins count separately. At {data.target} verified sign-ups or {data.target} tracked joins, VORNIX emails you and the referrer. The 5K reward then waits in this approval queue; review the counts before granting it.</p>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {data.milestoneHistogram.map((item) => <div key={item.milestone} className="border border-vornix-border bg-vornix-bg-secondary px-4 py-3 text-sm">
                <strong className="block">{item.milestone}+ verified referrals</strong>
                <span className="mt-1 block text-xs text-vornix-text-secondary">{item.websiteUsers} website sign-ups · {item.communityUsers} Telegram joins</span>
              </div>)}
            </div>
            <div className="mt-4 overflow-x-auto border border-vornix-border">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-vornix-bg-secondary border-b border-vornix-border">
                    <th className="text-left p-4 font-medium">User</th>
                    <th className="text-right p-4 font-medium tabular-nums">Website sign-ups</th>
                    <th className="text-right p-4 font-medium tabular-nums">Telegram group joins</th>
                    <th className="text-left p-4 font-medium">Reward</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-vornix-border">
                  {data.referrers.length > 0 ? (
                    data.referrers.map((r) => {
                      const rewardLabel = r.rewardStatus === 'GRANTED' ? 'Granted' : r.rewardStatus === 'ELIGIBLE' ? 'Pending approval' : 'Not yet';
                      const rewardColor = r.rewardStatus === 'GRANTED' ? 'text-green-400' : r.rewardStatus === 'ELIGIBLE' ? 'text-vornix-accent' : 'text-vornix-text-tertiary';
                      return (
                        <tr key={r.id}>
                          <td className="p-4">
                            <div className="font-medium">{r.name || r.email}</div>
                            <div className="text-vornix-text-tertiary">{r.email}</div>
                          </td>
                          <td className="p-4 text-right tabular-nums">
                            <strong>{r.websiteCount}</strong><span className="text-vornix-text-tertiary"> of {data.target}</span>
                            <div className="ml-auto mt-2 h-1.5 max-w-28 overflow-hidden rounded-full bg-vornix-border" role="progressbar" aria-label={`${r.email} website referral progress`} aria-valuemin={0} aria-valuemax={data.target} aria-valuenow={Math.min(r.websiteCount, data.target)}><div className="h-full bg-vornix-accent" style={{ width: `${Math.min(100, r.websiteCount / data.target * 100)}%` }} /></div>
                          </td>
                          <td className="p-4 text-right tabular-nums">
                            <strong>{r.communityCount}</strong><span className="text-vornix-text-tertiary"> of {data.target}</span>
                            <div className="ml-auto mt-2 h-1.5 max-w-28 overflow-hidden rounded-full bg-vornix-border" role="progressbar" aria-label={`${r.email} Telegram referral progress`} aria-valuemin={0} aria-valuemax={data.target} aria-valuenow={Math.min(r.communityCount, data.target)}><div className="h-full bg-vornix-accent" style={{ width: `${Math.min(100, r.communityCount / data.target * 100)}%` }} /></div>
                          </td>
                          <td className="p-4">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-medium ${rewardColor}`}>{rewardLabel}</span>
                          </td>
                        </tr>
                      );
                    })
                  ) : (
                    <tr>
                      <td colSpan={4} className="p-6 text-center text-vornix-text-secondary">
                        No verified website referrals or tracked community joins yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <form onSubmit={(event) => void save(event)} className="grid gap-6 border border-vornix-border bg-vornix-bg-secondary p-5 sm:p-7 lg:grid-cols-2">
            <div className="lg:col-span-2">
              <label className="flex items-center gap-3 text-sm">
                <input type="checkbox" checked={campaign.signupEnabled} onChange={(e) => setCampaign({ ...campaign, signupEnabled: e.target.checked })} />
                Count new verified account registrations from personal links
              </label>
            </div>
            <div>
              <label htmlFor="telegram-chat-id" className="mb-2 block text-xs uppercase tracking-widest">Telegram group chat ID</label>
              <input id="telegram-chat-id" className={field} value={campaign.telegramChatId ?? ''} onChange={(e) => setCampaign({ ...campaign, telegramChatId: e.target.value })} placeholder="-100…" />
            </div>
            <div>
              <label htmlFor="reward-product" className="mb-2 block text-xs uppercase tracking-widest">5K reward programme</label>
              <select id="reward-product" className={field} value={campaign.rewardProductId ?? ''} onChange={(e) => setCampaign({ ...campaign, rewardProductId: e.target.value })}>
                <option value="">Choose a 5K programme</option>
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.isPublished ? '' : ' (unpublished)'}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="telegram-target" className="mb-2 block text-xs uppercase tracking-widest">Verified joins per reward</label>
              <input id="telegram-target" className={field} type="number" min="2" max="100" value={campaign.telegramTarget} onChange={(e) => setCampaign({ ...campaign, telegramTarget: Number(e.target.value) })} />
            </div>
            <div className="flex items-end">
              <label className="flex min-h-12 items-center gap-3 text-sm">
                <input type="checkbox" checked={campaign.telegramEnabled} onChange={(e) => setCampaign({ ...campaign, telegramEnabled: e.target.checked })} />
                Enable Telegram referrals
              </label>
            </div>
            <div className="lg:col-span-2 text-sm leading-6 text-vornix-text-secondary">
              Bot token: {data.botConfigured ? 'configured in server environment' : 'missing from server environment'}. Telegram must add the bot as group admin with invite and member-update permissions. Keep the Telegram worker running on this PC. Review eligible rewards, then grant one complimentary 5K order. Missing stock stays queued; trading begins after monitoring and activation checks.
            </div>
            <button disabled={saving} className="min-h-11 w-fit bg-vornix-accent px-6 font-semibold text-black disabled:opacity-50">
              {saving ? 'Saving…' : 'Save referral settings'}
            </button>
          </form>

          <section>
            <h2 className="font-display text-2xl">Earned reward queue</h2>
            <p className="mt-2 text-sm text-vornix-text-secondary">Check for duplicate or fraudulent referrals before granting. Each grant rechecks referral count and creates one zero-cost order.</p>
            <div className="mt-4 divide-y divide-vornix-border border-y border-vornix-border">
              {data.rewards.length ? (
                data.rewards.map((r) => (
                  <div key={r.id} className="py-4 text-sm" aria-busy={busyRewardId === r.id}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="min-w-0 break-words">{r.owner.name || r.owner.email} · {r.milestone} {r.source === 'TELEGRAM_REFERRAL' ? 'community joins' : 'website referrals'}</span>
                      <div className="flex flex-wrap items-center gap-4">
                        <strong className="text-vornix-accent">{r.status}</strong>
                        {r.status === 'ELIGIBLE' && !r.grantedOrderId && (
                          <>
                            <button
                              type="button"
                              disabled={busyRewardId !== null || saving || !campaign.rewardProductId}
                              onClick={() => void review(r.id, 'GRANT')}
                              className="min-h-11 bg-vornix-accent px-4 font-semibold text-black disabled:opacity-50"
                            >
                              {busyRewardId === r.id ? 'Granting…' : 'Grant 5K account'}
                            </button>
                            <button
                              type="button"
                              disabled={busyRewardId !== null}
                              onClick={() => setReviewingId(r.id)}
                              className="min-h-11 underline disabled:opacity-50"
                            >
                              Review
                            </button>
                          </>
                        )}
                        {r.status === 'REJECTED' && !r.grantedOrderId && (
                          <button
                            type="button"
                            disabled={busyRewardId !== null}
                            onClick={() => void review(r.id, 'ELIGIBLE')}
                            className="min-h-11 underline disabled:opacity-50"
                          >
                            Restore
                          </button>
                        )}
                        {r.status === 'GRANTED' && r.order && ['PENDING', 'PAID'].includes(r.order.status) && (
                          <button
                            type="button"
                            disabled={busyRewardId !== null}
                            onClick={() => void review(r.id, 'GRANT')}
                            className="min-h-11 underline disabled:opacity-50"
                          >
                            {busyRewardId === r.id ? 'Retrying…' : 'Retry fulfillment'}
                          </button>
                        )}
                      </div>
                    </div>
                    {r.status === 'GRANTED' && (
                      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-vornix-text-secondary">
                        <span>
                          {r.order?.status === 'FULFILLED'
                            ? 'Account assigned · view activation status'
                            : r.order && ['PENDING', 'PAID'].includes(r.order.status)
                            ? 'Awaiting verified stock'
                            : 'Grant records need review in Payments'}
                        </span>
                        {r.order && <span className="break-all">Order {r.order.id} · no charge</span>}
                        {r.order?.evaluationId ? (
                          <a href="/admin/evaluations" className="min-h-11 content-center underline">
                            View evaluation
                          </a>
                        ) : (
                          <a href="/admin/payments" className="min-h-11 content-center underline">
                            View preparation queue
                          </a>
                        )}
                      </div>
                    )}
                    {reviewingId === r.id && r.status === 'ELIGIBLE' && !r.grantedOrderId && (
                      <div className="mt-4 flex flex-col gap-3 border-l border-vornix-accent pl-4 sm:flex-row">
                        <label className="min-w-0 flex-1">
                          <span className="mb-1 block text-xs text-vornix-text-secondary">Reason for rejecting this reward</span>
                          <input className={field} minLength={10} maxLength={300} value={reviewReason} onChange={(e) => setReviewReason(e.target.value)} />
                        </label>
                        <div className="flex items-end gap-3">
                          <button
                            type="button"
                            disabled={busyRewardId !== null || reviewReason.trim().length < 10 || reviewReason.trim().length > 300}
                            onClick={() => void review(r.id, 'REJECTED')}
                            className="min-h-11 bg-vornix-accent px-4 font-semibold text-black disabled:opacity-50"
                          >
                            Reject reward
                          </button>
                          <button
                            type="button"
                            disabled={busyRewardId !== null}
                            onClick={() => {
                              setReviewingId(null);
                              setReviewReason('');
                            }}
                            className="min-h-11 underline"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              ) : (
                <p className="py-6 text-sm text-vornix-text-secondary">No verified rewards yet.</p>
              )}
            </div>
          </section>

          <section>
            <h2 className="font-display text-2xl">Recent website referrals</h2>
            <div className="mt-4 divide-y divide-vornix-border border-y border-vornix-border">
              {data.recentSignups.length ? (
                data.recentSignups.map((item) => (
                  <div key={item.id} className="grid gap-1 py-4 text-sm sm:grid-cols-3">
                    <strong>{item.name || item.email}</strong>
                    <span className="text-vornix-text-secondary">Invited by {item.referredBy?.name || item.referredBy?.email || 'Unknown'}</span>
                    <time className="text-vornix-text-tertiary sm:text-right" dateTime={item.createdAt}>
                      {new Date(item.createdAt).toLocaleDateString()}
                    </time>
                  </div>
                ))
              ) : (
                <p className="py-6 text-sm text-vornix-text-secondary">No verified referral signups yet.</p>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
