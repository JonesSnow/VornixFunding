import { beforeEach, describe, expect, it, vi } from 'vitest';

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }));
vi.mock('@/lib/prisma', () => ({ getPrisma: () => ({ announcement: { findMany } }) }));

import { getActiveAnnouncements } from '@/lib/announcements/active';

describe('public active announcements', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns every active public announcement when requested for the homepage notes', async () => {
    const rows = Array.from({ length: 60 }, (_, index) => ({
      id: `announcement-${index}`, title: `Update ${index}`, body: 'VORNIX update', ctaHref: null, ctaLabel: null,
    }));
    findMany.mockResolvedValue(rows);

    const announcements = await getActiveAnnouncements('ALL', null);

    expect(announcements).toHaveLength(60);
    expect(findMany.mock.calls[0][0]).not.toHaveProperty('take');
    expect(findMany.mock.calls[0][0].where).toMatchObject({ isPublished: true, audience: 'ALL' });
  });
});
