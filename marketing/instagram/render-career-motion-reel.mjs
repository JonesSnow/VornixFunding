import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '').replace(/^([A-Za-z]):/, '$1:'));
const temp = path.join(os.tmpdir(), `vornix-career-motion-${Date.now()}`);
const output = path.join(dir, 'vornix-career-motion-reel-2026-11-30.mp4');
await mkdir(temp, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1, recordVideo: { dir: temp, size: { width: 1080, height: 1920 } } });
const page = await context.newPage();
await page.goto(pathToFileURL(path.join(dir, 'career-motion-reel.html')).href, { waitUntil: 'load' });
await page.waitForTimeout(16_000);
const webm = await page.video().path();
await context.close();
await browser.close();

execFileSync('ffmpeg', [
  '-y', '-i', webm, '-ss', '42', '-i', path.join(dir, 'mixkit-deep-urban-623.mp3'), '-t', '16',
  '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-profile:v', 'high', '-level', '4.1', '-crf', '19', '-preset', 'medium',
  '-af', 'afade=t=in:st=0:d=0.35,afade=t=out:st=15:d=1', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
  '-movflags', '+faststart', output,
], { stdio: 'ignore' });

console.log(output);
