import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '').replace(/^([A-Za-z]):/, '$1:'));
const html = path.join(dir, 'referral-offers-reel.html');
const audio = path.join(dir, 'referral-offers-reel-audio.wav');
const video = path.join(dir, 'vornix-referral-offers-reel-2026-12-01.mp4');
const temp = path.join(os.tmpdir(), `vornix-referral-reel-${Date.now()}`);
await mkdir(temp, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: 1080, height: 1920 },
  deviceScaleFactor: 1,
  recordVideo: { dir: temp, size: { width: 1080, height: 1920 } },
});
const page = await context.newPage();
await page.goto(pathToFileURL(html).href, { waitUntil: 'load' });
await page.waitForTimeout(15_000);
const webm = await page.video().path();
await context.close();
await browser.close();

execFileSync('ffmpeg', [
  '-y', '-i', webm, '-i', audio, '-t', '15',
  '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-profile:v', 'high',
  '-level', '4.1', '-crf', '18', '-preset', 'medium',
  '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
  '-movflags', '+faststart', video,
], { stdio: 'ignore' });

console.log(video);
