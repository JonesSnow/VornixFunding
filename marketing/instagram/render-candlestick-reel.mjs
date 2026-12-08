/** Finish the 10-second 3D VORNIX reel from the Blender frame sequence. */
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const directory = path.dirname(new URL(import.meta.url).pathname.replace(/^\//, '').replace(/^([A-Za-z]):/, '$1:'));
const frames = path.join(directory, 'frames-candles');
const output = path.join(directory, 'vornix-rules-kinetic-reel-2026-12-07.mp4');
const logo = `data:image/svg+xml;base64,${(await readFile(path.resolve(directory, '../../public/brand/vornix-logo.svg'))).toString('base64')}`;
const phases = [
  { tag: 'FIELD NOTE / 01', white: 'THE CHART<br>MOVES.', accent: 'YOUR RULES<br>DON’T.', foot: 'A serious trading path starts with clarity.' },
  { tag: 'BEFORE THE FIRST TRADE', white: 'KNOW THE<br>TARGET.', accent: 'KNOW THE<br>LIMIT.', foot: 'Choose your programme with the full rules in view.' },
  { tag: 'THE VORNIX STANDARD', white: 'BUILD A<br>RECORD.', accent: 'NOT A<br>GUESS.', foot: 'Skill &nbsp;·&nbsp; Discipline &nbsp;·&nbsp; Consistency' },
  { tag: 'YOUR NEXT MOVE', white: 'TRADE WITH<br>PURPOSE.', accent: 'START FROM<br>$7.', foot: 'Follow @vornixfunding for the public launch.' },
];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 }, deviceScaleFactor: 1 });
  for (let index = 0; index < phases.length; index++) {
    const phase = phases[index];
    await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
      * { box-sizing: border-box; }
      html,body { width:720px;height:1280px;margin:0;background:transparent;color:#f4f2ed;font-family:Bahnschrift,'Arial Narrow',Arial,sans-serif; }
      main { position:relative;width:720px;height:1280px;overflow:hidden; }
      main::before { content:'';position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.88) 0%,rgba(0,0,0,.66) 30%,transparent 51%,transparent 72%,rgba(0,0,0,.84) 100%); }
      .top { position:absolute;top:66px;left:44px;right:44px;display:flex;justify-content:space-between;align-items:center;gap:24px;border-bottom:1px solid rgba(244,242,237,.38);padding-bottom:21px; }
      .top img { width:250px;height:auto; }
      .top span { color:#d4d0cb;font-size:14px;letter-spacing:2.2px;font-weight:700;text-align:right; }
      .copy { position:absolute;top:194px;left:44px;right:38px; }
      .tag { color:#ff6945;font-size:18px;font-weight:700;letter-spacing:4.2px; }
      h1 { font-size:68px;line-height:.94;letter-spacing:-2.8px;font-weight:800;margin:25px 0 0; }
      h1 em { font-style:normal;color:#ff6945; }
      .foot { position:absolute;bottom:130px;left:44px;right:44px;padding-top:24px;border-top:2px solid #ff6945; }
      .foot strong { font-size:26px;line-height:1.15;font-weight:700;letter-spacing:-.3px; }
      .fine { position:absolute;bottom:69px;left:44px;right:44px;color:#b9b6b1;font-size:13px;line-height:1.35;letter-spacing:.8px; }
    </style></head><body><main>
      <div class="top"><img src="${logo}" alt="VORNIX"><span>TRADING / EVALUATIONS</span></div>
      <div class="copy"><div class="tag">${phase.tag}</div><h1>${phase.white}<br><em>${phase.accent}</em></h1></div>
      <div class="foot"><strong>${phase.foot}</strong></div>
      <div class="fine">VORNIX &nbsp; / &nbsp; Programme terms apply &nbsp;·&nbsp; Trading involves risk</div>
    </main></body></html>`, { waitUntil: 'load' });
    await page.screenshot({ path: path.join(frames, `overlay-${index + 1}.png`), omitBackground: true });
  }
} finally {
  await browser.close();
}

// Original, quiet rhythmic sound design. No licensed commercial track is embedded.
const sampleRate = 44_100;
const seconds = 10;
const samples = sampleRate * seconds;
const pcm = Buffer.alloc(44 + samples * 2);
pcm.write('RIFF', 0);
pcm.writeUInt32LE(pcm.length - 8, 4);
pcm.write('WAVEfmt ', 8);
pcm.writeUInt32LE(16, 16);
pcm.writeUInt16LE(1, 20);
pcm.writeUInt16LE(1, 22);
pcm.writeUInt32LE(sampleRate, 24);
pcm.writeUInt32LE(sampleRate * 2, 28);
pcm.writeUInt16LE(2, 32);
pcm.writeUInt16LE(16, 34);
pcm.write('data', 36);
pcm.writeUInt32LE(samples * 2, 40);
let random = 1839;
const noise = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 2147483648 - 1; };
const beat = 60 / 112;
for (let i = 0; i < samples; i++) {
  const t = i / sampleRate;
  const on = t % beat;
  const half = t % (beat / 2);
  const kick = on < .22 ? Math.sin(2 * Math.PI * (50 * on + 60 * (1 - Math.exp(-on * 28)) / 28)) * Math.exp(-on * 20) * .43 : 0;
  const hat = half < .055 ? noise() * Math.exp(-half * 85) * .035 : 0;
  const pad = (Math.sin(2 * Math.PI * 110 * t) + .42 * Math.sin(2 * Math.PI * 164.81 * t) + .32 * Math.sin(2 * Math.PI * 220 * t)) * .025 * (0.75 + .25 * Math.sin(2 * Math.PI * .18 * t));
  const master = Math.min(1, t / .25, (seconds - t) / .8);
  pcm.writeInt16LE(Math.round(Math.max(-1, Math.min(1, (kick + hat + pad) * master)) * 32767), 44 + i * 2);
}
const audio = path.join(frames, 'original-sound.wav');
await writeFile(audio, pcm);

const filter = [
  '[1:v]format=rgba,fade=t=in:st=0:d=0.35:alpha=1,fade=t=out:st=2.25:d=0.35:alpha=1[o1]',
  '[2:v]format=rgba,fade=t=in:st=2.4:d=0.35:alpha=1,fade=t=out:st=4.75:d=0.35:alpha=1[o2]',
  '[3:v]format=rgba,fade=t=in:st=4.9:d=0.35:alpha=1,fade=t=out:st=7.25:d=0.35:alpha=1[o3]',
  '[4:v]format=rgba,fade=t=in:st=7.4:d=0.35:alpha=1[o4]',
  '[0:v][o1]overlay=0:0[v1]',
  '[v1][o2]overlay=0:0[v2]',
  '[v2][o3]overlay=0:0[v3]',
  '[v3][o4]overlay=0:0,scale=1080:1920:flags=lanczos,format=yuv420p[video]',
].join(';');
const inputs = ['-framerate', '24', '-start_number', '1', '-i', path.join(frames, 'scene-%04d.jpg')];
for (let index = 1; index <= 4; index++) inputs.push('-loop', '1', '-framerate', '24', '-i', path.join(frames, `overlay-${index}.png`));
inputs.push('-i', audio);
execFileSync('ffmpeg', ['-y', ...inputs, '-filter_complex', filter, '-map', '[video]', '-map', '5:a', '-t', '10', '-r', '24',
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output], { stdio: 'ignore' });
console.log(output);
