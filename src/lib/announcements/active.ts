import { getPrisma } from '@/lib/prisma';

export async function getActiveAnnouncements(audience: 'ALL' | 'CUSTOMER', limit: number | null = 2) {
  const prisma = getPrisma();
  if (!prisma) return [];
  const now = new Date();
  try {
    return await prisma.announcement.findMany({
      where: { isPublished: true, audience: audience === 'ALL' ? 'ALL' : { in: ['ALL', 'CUSTOMER'] },
        OR: [{ startsAt: null }, { startsAt: { lte: now } }],
        AND: [{ OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
      },
      orderBy: [{ priority: 'desc' }, { createdAt: 'desc' }], ...(limit === null ? {} : { take: limit }),
      select: { id: true, title: true, body: true, ctaHref: true, ctaLabel: true },
    });
  } catch { return []; }
}
