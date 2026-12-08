import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from '@playwright/test';

const root = process.cwd();
const brandDir = join(root, 'public', 'brand');
const instagramDir = join(root, 'marketing', 'instagram');
const mark = await readFile(join(brandDir, 'vornix-mark.svg'), 'utf8');
const logo = await readFile(join(brandDir, 'vornix-logo.svg'), 'utf8');
const inner = (svg) => svg.match(/<svg[^>]*>([\s\S]*)<\/svg>/)?.[1]?.replace(/<title[^>]*>[\s\S]*?<\/title>/g, '').trim();
const markBody = inner(mark);
const logoBody = inner(logo);
if (!markBody || !logoBody) throw new Error('VORNIX SVG artwork could not be read.');

const avatar = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080" viewBox="0 0 1080 1080"><rect width="1080" height="1080" fill="#0E1012"/><g transform="translate(180 252) scale(4.8)">${markBody}</g></svg>`;
const share = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#0E1012"/><path d="M66 58h1068M66 572h1068" stroke="#34383B"/><g transform="translate(66 85) scale(1.2)">${logoBody}</g><text x="66" y="382" fill="#F4F2ED" font-family="Arial,Helvetica,sans-serif" font-size="69" font-weight="700" letter-spacing="-2">Make trading your profession.</text><text x="68" y="448" fill="#B7B8B6" font-family="Arial,Helvetica,sans-serif" font-size="27">Skill. Discipline. Consistency.</text><path d="M68 517h124" stroke="#FF6945" stroke-width="7"/></svg>`;

await mkdir(instagramDir, { recursive: true });
await writeFile(join(brandDir, 'vornix-avatar.svg'), avatar);
await writeFile(join(instagramDir, 'profile-vx.svg'), avatar);
await writeFile(join(brandDir, 'vornix-share.svg'), share);

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  const exportSvg = async (svg, path, width, height, transparent = false) => {
    const sized = /<svg[^>]*\bwidth=/.test(svg) ? svg : svg.replace('<svg ', `<svg width="${width}" height="${height}" `);
    await page.setViewportSize({ width, height });
    await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`);
    await page.screenshot({ path, clip: { x: 0, y: 0, width, height }, omitBackground: transparent });
  };
  await exportSvg(avatar, join(brandDir, 'vornix-avatar.png'), 1080, 1080);
  await exportSvg(avatar, join(instagramDir, 'profile-vx.png'), 1080, 1080);
  await exportSvg(share, join(brandDir, 'vornix-share.png'), 1200, 630);
  await exportSvg(logo, join(brandDir, 'vornix-email.png'), 640, 130, true);
  const appleIcon = avatar.replace('width="1080" height="1080"', 'width="180" height="180"');
  await exportSvg(appleIcon, join(root, 'src', 'app', 'apple-icon.png'), 180, 180);
} finally {
  await browser.close();
}
process.stdout.write('Exported VORNIX avatar, share image and email logo.\n');
