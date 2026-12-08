import { describe, expect, it } from 'vitest';
import { parseAnnouncement } from '@/lib/announcements/validation';

const valid = { title: 'New programme', body: 'Read the published rules before joining.', ctaLabel: 'View rules', ctaHref: '/public/trading-rules', audience: 'ALL', isPublished: true, startsAt: null, endsAt: null, priority: 10 };

describe('announcement validation', () => {
  it('accepts a scheduled internal announcement', () => {
    const result = parseAnnouncement({ ...valid, startsAt: '2026-12-01T00:00:00Z', endsAt: '2026-12-02T00:00:00Z' });
    expect('data' in result && result.data.ctaHref).toBe('/public/trading-rules');
  });
  it.each(['https://outside.example', '//outside.example', '/\\outside', 'javascript:alert(1)'])('rejects unsafe links: %s', (ctaHref) => {
    expect('error' in parseAnnouncement({ ...valid, ctaHref })).toBe(true);
  });
  it('rejects inverted schedule and incomplete button', () => {
    expect('error' in parseAnnouncement({ ...valid, startsAt: '2026-12-02', endsAt: '2026-12-01' })).toBe(true);
    expect('error' in parseAnnouncement({ ...valid, ctaLabel: '' })).toBe(true);
  });
});
