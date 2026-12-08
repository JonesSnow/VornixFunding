import { Role } from '@prisma/client';
import { getPrisma } from '@/lib/prisma';
import { queueCustomerEmail } from '@/lib/email/outbox';
import { queueCustomerNotification } from '@/lib/notifications/queue';
import type { Prisma } from '@prisma/client';

export const WEBSITE_REFERRAL_PROGRESS_MILESTONES = [1, 2, 5, 9];
export const WEBSITE_REFERRAL_MILESTONES = [10];
export const REFERRAL_REWARD_TARGET = 10;

type PrismaTx = Prisma.TransactionClient;

export async function checkWebsiteReferralMilestones(
  referrerId: string,
  tx?: PrismaTx
): Promise<void> {
  const prisma = tx ?? getPrisma();
  if (!prisma) return;

  const referralCount = await prisma.user.count({
    where: { referredById: referrerId, emailVerified: { not: null } },
  });

  for (const milestone of WEBSITE_REFERRAL_MILESTONES) {
    if (referralCount >= milestone) {
      // Skip if this milestone reward was already created.
      const existing = await prisma.referralReward.findUnique({
        where: { ownerId_milestone: { ownerId: referrerId, milestone } },
        select: { id: true },
      });
      if (existing) continue;

      // Atomic create; upsert avoids P2002 if two signups race. Emails are
      // idempotent (eventKey upsert), so a rare double-send is harmless.
      const reward = await prisma.referralReward.upsert({
        where: { ownerId_milestone: { ownerId: referrerId, milestone } },
        create: { ownerId: referrerId, milestone, status: 'ELIGIBLE' },
        update: {},
        include: { owner: { select: { id: true, email: true, name: true, emailVerified: true } } },
      });

      const owner = reward.owner;
      const writer = tx ?? prisma;

      {
        if (owner.emailVerified) {
          await queueCustomerEmail(writer, {
            to: owner.email,
            name: owner.name,
            eventKey: `referral-milestone:${referrerId}:${milestone}:owner`,
            subject: `You reached ${milestone} referral${milestone > 1 ? 's' : ''}!`,
            title: `You reached ${milestone} referral${milestone > 1 ? 's' : ''}!`,
            paragraphs: [
              `Congratulations! You have reached ${milestone} verified referral${milestone > 1 ? 's' : ''}.`,
              'Your reward is pending admin approval. We will notify you once it is granted.',
            ],
          });
        }
        await queueCustomerNotification(writer, {
          userId: owner.id,
          eventKey: `referral-milestone:${referrerId}:${milestone}:owner`,
          type: 'SYSTEM_ANNOUNCEMENT',
          title: `You reached ${milestone} referral${milestone > 1 ? 's' : ''}!`,
          content: `You have reached ${milestone} verified referral${milestone > 1 ? 's' : ''}. Your reward is pending admin approval.`,
        });

        const admins = await prisma.user.findMany({
          where: { role: { in: [Role.ADMIN, Role.SUPER_ADMIN] }, emailVerified: { not: null } },
          select: { id: true, email: true, name: true, emailVerified: true },
        });
        for (const admin of admins) {
          const eventKey = `referral-milestone:${referrerId}:${milestone}:admin:${admin.id}`;
          const adminContent = `${owner.name || owner.email} reached ${milestone} verified referral${milestone > 1 ? 's' : ''} and is eligible for a reward.`;
          await queueCustomerNotification(writer, {
            userId: admin.id,
            eventKey,
            type: 'SYSTEM_ANNOUNCEMENT',
            title: 'New referral milestone reached',
            content: adminContent,
          });
          if (admin.emailVerified) {
            await queueCustomerEmail(writer, {
              to: admin.email,
              name: admin.name,
              eventKey,
              subject: 'Referral milestone reached',
              title: 'New referral milestone reached',
              paragraphs: [adminContent],
            });
          }
        }
      }
    }
  }
}
