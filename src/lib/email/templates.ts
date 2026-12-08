export type BrandedEmail = { text: string; html: string };
export const EMAIL_LOGO_CID = 'vornix-logo@vornix';

const BODY_COLOR = '#D6D9D7';
const MUTED_COLOR = '#AEB5B2';
const ACCENT_COLOR = '#FF6B4A';

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function buildBrandedEmail(title: string, paragraphs: string[], action?: { label: string; url: string }): BrandedEmail {
  const safeTitle = escapeHtml(title);
  const safeAction = action && /^https?:\/\//i.test(action.url) ? action : null;
  const text = [title, ...paragraphs, ...(safeAction ? [`${safeAction.label}: ${safeAction.url}`] : []), 'VORNIX · Trading with purpose'].join('\n\n');
  const body = paragraphs.map(renderParagraph).join('');
  const actionHtml = safeAction ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 0"><tr><td bgcolor="${ACCENT_COLOR}" style="background:${ACCENT_COLOR};border-radius:3px"><a href="${escapeHtml(safeAction.url)}" style="display:inline-block;padding:14px 22px;color:#111314;font-family:Arial,Helvetica,sans-serif;font-size:14px;font-weight:700;line-height:20px;text-decoration:none">${escapeHtml(safeAction.label)}</a></td></tr></table>` : '';
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${safeTitle}</title></head><body style="margin:0;padding:0;background:#101214;color:#F4F2ED;font-family:Arial,Helvetica,sans-serif"><div style="display:none;font-size:1px;line-height:1px;color:#101214;max-height:0;max-width:0;opacity:0;overflow:hidden">${safeTitle}</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#101214" style="width:100%;background:#101214"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#1B1E21;border:1px solid #34383B"><tr><td style="height:3px;background:${ACCENT_COLOR};font-size:0;line-height:0">&nbsp;</td></tr><tr><td style="padding:25px 30px;border-bottom:1px solid #34383B"><img src="cid:${EMAIL_LOGO_CID}" width="170" height="35" alt="VORNIX" style="display:block;width:170px;height:auto;border:0;color:#F4F2ED;font-size:20px;font-weight:700"></td></tr><tr><td style="padding:34px 30px 22px"><h1 style="margin:0 0 25px;color:#F4F2ED;font-family:Arial,Helvetica,sans-serif;font-size:27px;font-weight:700;line-height:1.25;letter-spacing:-0.5px">${safeTitle}</h1>${body}${actionHtml}</td></tr><tr><td style="padding:19px 30px;border-top:1px solid #34383B;color:${MUTED_COLOR};font-size:11px;line-height:18px;letter-spacing:0.08em">VORNIX&nbsp; · &nbsp;TRADING WITH PURPOSE</td></tr></table></td></tr></table></body></html>`;
  return { text, html };
}

function renderParagraph(paragraph: string): string {
  if (paragraph.startsWith('Reason: ')) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 16px;background:#262322;border-left:3px solid ${ACCENT_COLOR}"><tr><td style="padding:14px 16px"><p style="margin:0 0 6px;color:${ACCENT_COLOR};font-size:10px;font-weight:700;line-height:14px;letter-spacing:0.14em">REASON</p><p style="margin:0;color:#F4F2ED;font-size:15px;line-height:23px">${escapeHtml(paragraph.slice(8))}</p></td></tr></table>`;
  }
  if (/^\d{6}$/.test(paragraph)) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:4px 0 22px;background:#25292B;border:1px solid #42494A"><tr><td align="center" style="padding:18px 10px;color:#F4F2ED;font-family:Consolas,Menlo,monospace;font-size:31px;font-weight:700;line-height:36px;letter-spacing:0.22em">${paragraph}</td></tr></table>`;
  }
  const platform = /^Broker: (.+)\. Server: (.+)\.$/s.exec(paragraph);
  if (platform) {
    return `<p style="margin:0 0 17px;color:${BODY_COLOR};font-size:15px;line-height:25px"><strong style="color:${MUTED_COLOR};font-size:12px">BROKER</strong><br>${escapeHtml(platform[1])}<br><strong style="color:${MUTED_COLOR};font-size:12px">SERVER</strong><br>${escapeHtml(platform[2])}</p>`;
  }
  const access = /^MT5 login: (.+)\. Master password: (.+)\.$/s.exec(paragraph);
  if (access) {
    return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;margin:0 0 18px;background:#25292B;border:1px solid #42494A"><tr><td style="padding:16px 18px"><p style="margin:0 0 12px;color:${MUTED_COLOR};font-size:10px;font-weight:700;line-height:14px;letter-spacing:0.14em">ACCOUNT ACCESS</p><p style="margin:0 0 5px;color:${MUTED_COLOR};font-size:11px;line-height:16px">MT5 LOGIN</p><p style="margin:0 0 14px;color:#F4F2ED;font-family:Consolas,Menlo,monospace;font-size:15px;line-height:22px;word-break:break-all">${escapeHtml(access[1])}</p><p style="margin:0 0 5px;color:${MUTED_COLOR};font-size:11px;line-height:16px">MASTER PASSWORD</p><p style="margin:0;color:#F4F2ED;font-family:Consolas,Menlo,monospace;font-size:15px;line-height:22px;word-break:break-all">${escapeHtml(access[2])}</p></td></tr></table>`;
  }
  return `<p style="margin:0 0 17px;color:${BODY_COLOR};font-size:15px;line-height:24px">${escapeHtml(paragraph)}</p>`;
}

const otpSubjects: Record<string, string> = {
  SIGN_UP: 'Verify your VORNIX email',
  SIGN_IN: 'Your VORNIX sign-in code',
  PASSWORD_RESET: 'Your VORNIX password reset code',
};

export function buildOtpEmail(purpose: string, code: string): { subject: string; text: string; html: string } {
  const subject = otpSubjects[purpose] ?? 'Your VORNIX verification code';
  const content = buildBrandedEmail('Your verification code', [
    'Enter this code in VORNIX to continue:',
    code,
    'The code expires in 10 minutes and can be used once. If you did not request it, you can ignore this message.',
  ]);
  return { subject, ...content };
}
