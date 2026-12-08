import { NextRequest, NextResponse } from 'next/server';
import { getPrisma, getUserIdFromSession, getUserRoleFromSession } from '@/lib/prisma';
import { telegramCall } from '@/lib/referrals/telegram-api';

export async function POST(request: NextRequest) {
  const userId = await getUserIdFromSession(request);
  if (!userId) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 });
  if (await getUserRoleFromSession(request) !== 'CUSTOMER') return NextResponse.json({ error: 'Customer access required.' }, { status: 403 });
  const prisma = getPrisma();
  if (!prisma) return NextResponse.json({ error: 'Database unavailable.' }, { status: 503 });
  const [user, campaign, existing] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { emailVerified: true } }),
    prisma.referralCampaign.findUnique({ where: { id: 'default' } }),
    prisma.telegramInvite.findUnique({ where: { ownerId: userId } }),
  ]);
  if (!user?.emailVerified) return NextResponse.json({ error: 'Verify your email first.' }, { status: 403 });
  if (!campaign?.telegramEnabled || !campaign.telegramChatId || !process.env.TELEGRAM_BOT_TOKEN) return NextResponse.json({ error: 'Telegram referrals are not available yet.' }, { status: 503 });
  if (existing) return NextResponse.json({ inviteLink: existing.inviteLink });
  let createdLink: string | null = null;
  try {
    const result = await telegramCall<{ invite_link: string }>('createChatInviteLink', { chat_id: campaign.telegramChatId, name: `VORNIX ${userId.slice(0, 12)}`, creates_join_request: false });
    createdLink = result.invite_link;
    const invite = await prisma.telegramInvite.create({ data: { ownerId: userId, inviteLink: result.invite_link } });
    return NextResponse.json({ inviteLink: invite.inviteLink }, { status: 201 });
  } catch {
    const raced = await prisma.telegramInvite.findUnique({ where: { ownerId: userId } });
    if (createdLink && raced?.inviteLink !== createdLink) {
      try { await telegramCall('revokeChatInviteLink', { chat_id: campaign.telegramChatId, invite_link: createdLink }); } catch { /* Keep the saved invite authoritative. */ }
    }
    if (raced) return NextResponse.json({ inviteLink: raced.inviteLink });
    return NextResponse.json({ error: 'Telegram invite could not be created. Check the bot permissions.' }, { status: 503 });
  }
}
