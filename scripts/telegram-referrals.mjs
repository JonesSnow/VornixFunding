import { PrismaClient } from '@prisma/client';
import { fileURLToPath } from 'node:url';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
setNextEnvironmentMode('development');
loadEnvConfig(root);
const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token || !process.env.DATABASE_URL) {
  console.error('[TELEGRAM] Set TELEGRAM_BOT_TOKEN and DATABASE_URL before starting the community worker.');
  process.exit(1);
}
const prisma = new PrismaClient();
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stopping = true; });
const active = (member) => member?.status === 'member' || member?.status === 'administrator' || member?.status === 'creator' || (member?.status === 'restricted' && member?.is_member);

async function poll(offset) {
  const response = await fetch(`https://api.telegram.org/bot${token}/getUpdates`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ offset, timeout: 20, limit: 50, allowed_updates: ['chat_member'] }),
    signal: AbortSignal.timeout(28_000),
  });
  const body = await response.json();
  if (!response.ok || !body.ok) throw new Error('Telegram polling failed. Check bot token, network, and webhook configuration.');
  return body.result;
}

async function processUpdate(update) {
  const change = update.chat_member;
  await prisma.$transaction(async (tx) => {
    const campaign = await tx.referralCampaign.findUnique({ where: { id: 'default' } });
    if (campaign && update.update_id < campaign.telegramUpdateOffset) return;
    if (campaign?.telegramEnabled && String(change?.chat?.id) === campaign.telegramChatId && change?.new_chat_member?.user && !change.new_chat_member.user.is_bot) {
      const telegramUserId = String(change.new_chat_member.user.id);
      const joined = !active(change.old_chat_member) && active(change.new_chat_member);
      const left = active(change.old_chat_member) && !active(change.new_chat_member);
      if (left) {
        const previous = await tx.telegramJoin.findUnique({ where: { telegramUserId }, select: { invite: { select: { ownerId: true } }, inviteId: true } });
        await tx.telegramJoin.updateMany({ where: { telegramUserId, active: true }, data: { active: false, lastVerifiedAt: new Date() } });
        if (previous) {
          const remaining = await tx.telegramJoin.count({ where: { inviteId: previous.inviteId, active: true } });
          await tx.referralReward.updateMany({ where: { ownerId: previous.invite.ownerId, milestone: { gt: remaining }, status: 'ELIGIBLE' }, data: { status: 'ON_HOLD' } });
        }
      }
      if (joined && change.invite_link?.invite_link) {
        const invite = await tx.telegramInvite.findUnique({ where: { inviteLink: change.invite_link.invite_link } });
        if (invite) {
          const existing = await tx.telegramJoin.findUnique({ where: { telegramUserId } });
          if (!existing) await tx.telegramJoin.create({ data: { inviteId: invite.id, telegramUserId, active: true, lastVerifiedAt: new Date() } });
          else if (existing.inviteId === invite.id) await tx.telegramJoin.update({ where: { id: existing.id }, data: { active: true, lastVerifiedAt: new Date() } });
          const count = await tx.telegramJoin.count({ where: { inviteId: invite.id, active: true } });
          await tx.referralReward.updateMany({ where: { ownerId: invite.ownerId, milestone: { lte: count }, status: 'ON_HOLD' }, data: { status: 'ELIGIBLE' } });
          for (let milestone = campaign.telegramTarget; milestone <= count; milestone += campaign.telegramTarget) {
            const prior = await tx.referralReward.findUnique({ where: { ownerId_milestone: { ownerId: invite.ownerId, milestone } }, select: { id: true } });
            if (!prior) {
              const reward = await tx.referralReward.create({ data: { ownerId: invite.ownerId, milestone } });
              await tx.notification.create({ data: { userId: invite.ownerId, eventKey: `referral-reward:${reward.id}:owner`, type: 'SYSTEM_ANNOUNCEMENT', title: 'Community reward eligible', content: `${milestone} verified community joins have been recorded. Your 5K demo account reward is awaiting VORNIX review.` } });
              const [owner, admins] = await Promise.all([
                tx.user.findUnique({ where: { id: invite.ownerId }, select: { email: true, name: true } }),
                tx.user.findMany({ where: { role: { in: ['ADMIN', 'SUPER_ADMIN'] }, emailVerified: { not: null } }, select: { id: true, email: true, name: true } }),
              ]);
              if (admins.length) await tx.notification.createMany({ data: admins.map((admin) => ({ userId: admin.id, eventKey: `referral-reward:${reward.id}:admin:${admin.id}`, type: 'SYSTEM_ANNOUNCEMENT', title: 'Community reward needs review', content: `A trader reached ${milestone} verified Telegram joins. Review the reward in Admin → Referrals.` })), skipDuplicates: true });
              const emailRows = [];
              if (owner?.email) emailRows.push({
                recipientEmail: owner.email, recipientName: owner.name,
                eventKey: `referral-reward:${reward.id}:eligible:owner-email`,
                subject: 'Your VORNIX community reward is ready for review',
                textBody: `Hello ${owner.name || 'Trader'},\n\nYour invite link has reached ${milestone} active community joins. Your 5K account reward is now waiting for VORNIX admin approval. We will email you again after the review.`,
              });
              for (const admin of admins) emailRows.push({
                recipientEmail: admin.email, recipientName: admin.name,
                eventKey: `referral-reward:${reward.id}:eligible:admin-email:${admin.id}`,
                subject: 'VORNIX referral reward needs approval',
                textBody: `A trader reached ${milestone} verified Telegram joins. Review the reward in Admin → Referrals before granting the complimentary 5K account.`,
              });
              if (emailRows.length) await tx.emailOutbox.createMany({ data: emailRows, skipDuplicates: true });
              await tx.auditLog.create({ data: { actorType: 'SERVICE', action: 'REFERRAL_REWARD_ELIGIBLE', resource: 'ReferralReward', resourceId: reward.id, details: { ownerId: invite.ownerId, milestone } } });
            }
          }
          console.log(`[TELEGRAM] Verified member event; invite owner ${invite.ownerId.slice(0, 8)}; active joins ${count}.`);
        }
      }
    }
    if (campaign) await tx.referralCampaign.update({ where: { id: 'default' }, data: { telegramUpdateOffset: update.update_id + 1 } });
  });
}

console.log('[TELEGRAM] Community membership worker started. Rewards require verified member events.');
while (!stopping) {
  try {
    const campaign = await prisma.referralCampaign.findUnique({ where: { id: 'default' } });
    if (!campaign?.telegramEnabled || !campaign.telegramChatId) {
      await new Promise((resolve) => setTimeout(resolve, 10_000));
      continue;
    }
    const updates = await poll(campaign.telegramUpdateOffset);
    for (const update of updates) { if (stopping) break; await processUpdate(update); }
  } catch (error) {
    console.error('[TELEGRAM]', error instanceof Error ? error.message : 'Worker error.');
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
}
await prisma.$disconnect();
