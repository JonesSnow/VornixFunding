import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL, resolve } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '').replace(/^([A-Za-z]):/, '$1:'));
const html = path.resolve(dir, 'career-campaign.html');
const postFile = path.resolve(dir, 'career-launch-post-2026-11-30.png');
const videoFile = path.resolve(dir, 'career-launch-reel-2026-12-02.mp4');
const temp = path.join(os.tmpdir(), `vornix-reel-${Date.now()}`);
await mkdir(temp, { recursive: true });

const browser = await chromium.launch({ headless: true });
const postContext = await browser.newContext({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
const postPage = await postContext.newPage();
await postPage.goto(`${pathToFileURL(html).href}?format=post`, { waitUntil: 'load' });
await postPage.screenshot({ path: postFile, type: 'png' });
await postContext.close();

const reelContext = await browser.newContext({
  viewport: { width: 1080, height: 1920 },
  deviceScaleFactor: 1,
  recordVideo: { dir: temp, size: { width: 1080, height: 1920 } },
});
const reelPage = await reelContext.newPage();
await reelPage.goto(`${pathToFileURL(html).href}?format=reel`, { waitUntil: 'load' });
await reelPage.waitForTimeout(10_000);
const webm = await reelPage.video().path();
await reelContext.close();
await browser.close();

execFileSync('ffmpeg', [
  '-y', '-i', webm, '-an', '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264',
  '-profile:v', 'high', '-level', '4.1', '-crf', '20', '-preset', 'medium',
  '-movflags', '+faststart', videoFile,
], { stdio: 'ignore' });

console.log(JSON.stringify({ postFile, videoFile }));
