/** Render a dedicated, grid-safe cover for the animated VORNIX rules Reel. */
import { chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const directory = path.dirname(fileURLToPath(import.meta.url));
const scene = (await readFile(path.join(directory, 'frames-candles', 'scene-0130.jpg'))).toString('base64');
const logo = (await readFile(path.resolve(directory, '../../public/brand/vornix-logo.svg'))).toString('base64');
const output = path.join(directory, 'vornix-rules-kinetic-cover-2026-12-08.png');

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  await page.setContent(`<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing:border-box; }
    html,body { width:1080px;height:1920px;margin:0;overflow:hidden;background:#020405;color:#f6f3ee;font-family:Bahnschrift,'Arial Narrow',Arial,sans-serif; }
    main { position:relative;width:1080px;height:1920px;overflow:hidden; }
    .scene { position:absolute;inset:0;width:100%;height:100%;object-fit:cover; }
    .shade { position:absolute;inset:0;background:linear-gradient(180deg,#020405 0%,rgba(2,4,5,.94) 19%,rgba(2,4,5,.84) 42%,rgba(2,4,5,.14) 71%,rgba(2,4,5,.55) 100%); }
    .rail { position:absolute;left:74px;right:74px;top:328px;display:flex;align-items:center;justify-content:space-between;padding-bottom:28px;border-bottom:2px solid rgba(246,243,238,.42); }
    .rail img { width:342px;height:auto; }
    .rail span { font-size:20px;font-weight:800;letter-spacing:3px;color:#c8c4c0; }
    .label { position:absolute;left:74px;top:510px;font-size:26px;letter-spacing:6px;font-weight:800;color:#ff6945; }
    h1 { position:absolute;left:70px;top:590px;margin:0;font-size:148px;letter-spacing:-8px;line-height:.91;font-weight:900; }
    h1 em { font-style:normal;color:#ff6945; }
    .rule { position:absolute;left:74px;right:74px;top:1430px;height:3px;background:#ff6945; }
    .footer { position:absolute;left:74px;right:74px;top:1468px;display:flex;align-items:center;justify-content:space-between;font-size:24px;font-weight:800;letter-spacing:3px; }
  </style></head><body><main>
    <img class="scene" src="data:image/jpeg;base64,${scene}" alt="">
    <div class="shade"></div>
    <div class="rail"><img src="data:image/svg+xml;base64,${logo}" alt="VORNIX"><span>TRADING / EVALUATIONS</span></div>
    <div class="label">FIELD NOTE / 01</div>
    <h1>TRADE<br>WITH<br><em>CLARITY.</em></h1>
    <div class="rule"></div>
    <div class="footer"><span>TARGETS</span><span>LIMITS</span><span>DISCIPLINE</span></div>
  </main></body></html>`, { waitUntil: 'load' });
  await page.screenshot({ path: output });
  console.log(output);
} finally {
  await browser.close();
}
