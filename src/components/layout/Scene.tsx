'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';

type Point = [number, number, number];
const rad = Math.PI / 180;
const tilt = 22 * rad;
const markets = [
  { name: 'INDIA', lon: 72.88, lat: 19.08 },
  { name: 'LONDON', lon: -0.13, lat: 51.51 },
  { name: 'NEW YORK', lon: -74.01, lat: 40.71 },
];
const sphere = (lon: number, lat: number): Point => [
  Math.cos(lat * rad) * Math.sin(lon * rad), Math.sin(lat * rad), Math.cos(lat * rad) * Math.cos(lon * rad),
];
const grid: Point[][] = [];
for (let lon = -180; lon < 180; lon += 20) {
  grid.push(Array.from({ length: 61 }, (_, i) => sphere(lon, i * 3 - 90)));
}
for (let lat = -60; lat <= 60; lat += 20) {
  grid.push(Array.from({ length: 121 }, (_, i) => sphere(i * 3 - 180, lat)));
}

// Natural Earth 1:110m coastlines, v5.1.2, public domain. No map service is needed.
function draw(ctx: CanvasRenderingContext2D, coasts: Point[][], longitude: number) {
  const cx = 320, cy = 217, radius = 164;
  const cos = Math.cos(longitude), sin = Math.sin(longitude);
  const project = ([x, y, z]: Point): Point => {
    const depth = z * cos + x * sin;
    return [cx + radius * (x * cos - z * sin), cy - radius * (y * Math.cos(tilt) - depth * Math.sin(tilt)),
      y * Math.sin(tilt) + depth * Math.cos(tilt)];
  };
  function stroke(lines: Point[][], color: string, width: number) {
    ctx.beginPath();
    for (const line of lines) {
      let connected = false;
      for (const point of line) {
        const [x, y, depth] = project(point);
        if (depth > 0) {
          if (connected) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        }
        connected = depth > 0;
      }
    }
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  ctx.clearRect(0, 0, 640, 454);
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, radius + 17, 0, 2 * Math.PI);
  ctx.strokeStyle = 'rgba(186, 161, 105, .16)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(cx, cy, radius + 32, radius + 9, -0.27, 0.13, Math.PI * 1.34);
  ctx.strokeStyle = 'rgba(210, 187, 130, .38)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.shadowColor = 'rgba(2, 8, 6, .8)'; ctx.shadowBlur = 30; ctx.shadowOffsetY = 15;
  const surface = ctx.createRadialGradient(cx - 58, cy - 76, 9, cx + 32, cy + 22, radius * 1.35);
  surface.addColorStop(0, '#315941'); surface.addColorStop(.55, '#183b2c'); surface.addColorStop(1, '#071b15');
  ctx.fillStyle = surface; ctx.fill(); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, radius, 0, 2 * Math.PI); ctx.clip();
  stroke(grid, 'rgba(171, 188, 157, .28)', 0.7);
  stroke(coasts, 'rgba(206, 184, 127, .22)', 3.2);
  stroke(coasts, '#dfcc9c', 1.05);
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
  ctx.strokeStyle = '#9ab69a'; ctx.lineWidth = 1.1; ctx.stroke();

  ctx.beginPath();
  for (let i = 0; i < 120; i++) {
    const bearing = i * Math.PI / 60, major = i % 5 === 0;
    const dx = Math.cos(bearing), dy = Math.sin(bearing);
    ctx.moveTo(cx + 178 * dx, cy + 178 * dy);
    ctx.lineTo(cx + (major ? 185 : 181) * dx, cy + (major ? 185 : 181) * dy);
  }
  ctx.strokeStyle = '#708575'; ctx.lineWidth = 1; ctx.stroke();
  for (const market of markets) {
    const [x, y, depth] = project(sphere(market.lon, market.lat));
    if (depth < 0.18) continue;
    const direction = x < cx ? -1 : 1;
    ctx.beginPath(); ctx.arc(x, y, 7.5, 0, 2 * Math.PI);
    ctx.strokeStyle = 'rgba(232, 205, 143, .5)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, 3, 0, 2 * Math.PI);
    ctx.fillStyle = '#f4db9f'; ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + direction * 5, y); ctx.lineTo(x + direction * 22, y - 12);
    const labelX = cx + direction * 208;
    ctx.lineTo(labelX, y - 12); ctx.strokeStyle = '#beaa7d'; ctx.stroke();
    ctx.textAlign = direction < 0 ? 'end' : 'start'; ctx.font = '600 12px monospace';
    ctx.fillStyle = '#f1e8cb'; ctx.fillText(market.name, labelX + direction * 5, y - 8);
  }
}

export default function Scene() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const angle = useRef(80 * rad);
  const [ready, setReady] = useState(false);
  const [coasts, setCoasts] = useState<Point[][]>();
  useEffect(() => {
    const abort = new AbortController();
    fetch('/images/atlas-coasts.json', { signal: abort.signal })
      .then(response => { if (!response.ok) throw new Error(); return response.json(); })
      .then((lines: number[][][]) => setCoasts(lines.map(line => line.map(([x, y]) => sphere(x, y)))))
      .catch(() => { /* The original engraved plate is available on the first paint. */ });
    return () => abort.abort();
  }, []);
  useEffect(() => {
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (!el || !ctx || !coasts) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false, timer: ReturnType<typeof setInterval> | undefined, last = 0;
    function paint() {
      draw(ctx!, coasts!, angle.current);
    }
    function schedule() {
      clearInterval(timer);
      if (!visible || document.hidden || motion.matches) return;
      last = performance.now();
      timer = setInterval(() => {
        const now = performance.now();
        angle.current = (angle.current + Math.min(250, now - last) * 2 * Math.PI / 100_000) % (2 * Math.PI);
        last = now; paint();
      }, 60);
    }
    const resize = new ResizeObserver(() => {
      const scale = Math.min(devicePixelRatio || 1, 2) * el.clientWidth / 640;
      if (!scale) return;
      el.width = Math.round(640 * scale); el.height = Math.round(454 * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0); paint(); setReady(true);
    });
    const view = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; schedule(); });
    resize.observe(el); view.observe(el);
    document.addEventListener('visibilitychange', schedule); motion.addEventListener('change', schedule);
    return () => { clearInterval(timer); view.disconnect(); resize.disconnect();
      document.removeEventListener('visibilitychange', schedule); motion.removeEventListener('change', schedule); };
  }, [coasts]);
  return (
    <div className="atlas-stage" data-ready={ready || undefined}>
      <Image className="home-atlas-plate" src="/images/evaluation-atlas.svg" alt="" width={640} height={454} unoptimized priority />
      <canvas ref={canvas} className="atlas-motion" aria-hidden="true" />
    </div>
  );
}
