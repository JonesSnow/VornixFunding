export type AnnouncementInput = {
  title: string; body: string; ctaLabel: string | null; ctaHref: string | null;
  audience: 'ALL' | 'CUSTOMER'; isPublished: boolean;
  startsAt: Date | null; endsAt: Date | null; priority: number;
};

export function parseAnnouncement(value: unknown): { data: AnnouncementInput } | { error: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Enter announcement details.' };
  const input = value as Record<string, unknown>;
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  const body = typeof input.body === 'string' ? input.body.trim() : '';
  const ctaLabel = typeof input.ctaLabel === 'string' ? input.ctaLabel.trim() : '';
  const ctaHref = typeof input.ctaHref === 'string' ? input.ctaHref.trim() : '';
  if (!title || title.length > 100) return { error: 'Title must be 1–100 characters.' };
  if (!body || body.length > 600) return { error: 'Message must be 1–600 characters.' };
  if (ctaLabel.length > 40 || ctaHref.length > 200 || Boolean(ctaLabel) !== Boolean(ctaHref)) return { error: 'Enter both a button label and an internal link.' };
  if (ctaHref && (!ctaHref.startsWith('/') || ctaHref.startsWith('//') || ctaHref.includes('\\') || /[\u0000-\u001f]/.test(ctaHref))) return { error: 'Button link must be an internal page.' };
  if (input.audience !== 'ALL' && input.audience !== 'CUSTOMER') return { error: 'Choose a valid audience.' };
  if (typeof input.isPublished !== 'boolean') return { error: 'Choose whether the announcement is published.' };
  const parseDate = (field: unknown) => field === null || field === '' || field === undefined ? null : typeof field === 'string' && !Number.isNaN(Date.parse(field)) ? new Date(field) : 'invalid';
  const startsAt = parseDate(input.startsAt);
  const endsAt = parseDate(input.endsAt);
  if (startsAt === 'invalid' || endsAt === 'invalid' || (startsAt && endsAt && endsAt <= startsAt)) return { error: 'Enter a valid announcement schedule.' };
  const priority = Number(input.priority ?? 0);
  if (!Number.isInteger(priority) || priority < 0 || priority > 100) return { error: 'Priority must be between 0 and 100.' };
  return { data: { title, body, ctaLabel: ctaLabel || null, ctaHref: ctaHref || null, audience: input.audience, isPublished: input.isPublished, startsAt, endsAt, priority } };
}
