import { spawn, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { createConnection } from 'node:net';
import { basename, join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolveLocalPort } from './local-runtime.mjs';
import { loadEnvConfig, setNextEnvironmentMode } from './next-env-loader.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const python = join(root, 'agent', '.venv', 'Scripts', 'python.exe');
const role = process.argv[2];
const shutdown = new AbortController();
const MONITOR_HEARTBEAT_TIMEOUT_MS = 4 * 60 * 1000;
const MONITOR_HEALTH_POLL_MS = 30 * 1000;
let child;

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ host: '127.0.0.1', port });
    const finish = (occupied) => { socket.destroy(); resolve(occupied); };
    socket.once('connect', () => finish(true));
    socket.once('error', (error) => finish(error.code !== 'ECONNREFUSED'));
    socket.setTimeout(2000, () => finish(true));
  });
}

function stopChild() {
  if (child?.pid && child.exitCode === null && child.signalCode === null) {
    spawnSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
  }
  child = null;
}

async function watchMonitorHealth(url, processToWatch, signal) {
  const startedAt = Date.now();
  while (!signal.aborted && processToWatch.exitCode === null && processToWatch.signalCode === null) {
    try { await wait(MONITOR_HEALTH_POLL_MS, undefined, { signal }); }
    catch { break; }
    if (signal.aborted || processToWatch.exitCode !== null || processToWatch.signalCode !== null) break;
    try {
      const response = await fetch(`${url}/api/monitoring`, { signal: AbortSignal.timeout(5000) });
      const health = await response.json();
      const ageSeconds = Number(health?.agent?.ageSeconds);
      if (Date.now() - startedAt >= MONITOR_HEARTBEAT_TIMEOUT_MS &&
          Number.isFinite(ageSeconds) && ageSeconds > MONITOR_HEARTBEAT_TIMEOUT_MS / 1000) {
        console.error(`[VORNIX MT5 MONITOR] Heartbeat is ${Math.floor(ageSeconds)} seconds old; restarting the stuck local agent.`);
        spawnSync('taskkill.exe', ['/PID', String(processToWatch.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
        return;
      }
    } catch { /* Do not kill the monitor when the website itself is temporarily unreachable. */ }
  }
}

function runChild(label, command, args, env) {
  console.log(`[VORNIX ${label}] Starting.`);
  child = spawn(command, args, { cwd: root, env, stdio: 'inherit', windowsHide: true });
  const currentChild = child;
  const watchdogStop = new AbortController();
  if (label === 'MT5 MONITOR') void watchMonitorHealth(env.VORNIX_API_URL, currentChild, watchdogStop.signal);
  return new Promise((resolve) => {
    currentChild.once('error', (error) => {
      watchdogStop.abort();
      resolve({ code: 1, detail: error.code ?? 'startup error' });
    });
    currentChild.once('exit', (code, signal) => {
      watchdogStop.abort();
      resolve({ code: code ?? 1, detail: signal ?? 'process exited' });
    });
  });
}

async function waitForWebsite(url) {
  while (!shutdown.signal.aborted) {
    try {
      const response = await fetch(`${url}/api/monitoring`, { signal: AbortSignal.timeout(5000) });
      const status = await response.json();
      if (status.database === 'connected') return;
    } catch { /* The website or database is starting; keep waiting. */ }
    console.log('[VORNIX MONITOR] Waiting for the website and database.');
    await wait(10_000, undefined, { signal: shutdown.signal });
  }
}

function startTerminalIfNeeded(env) {
  const terminal = env.METATRADER5_TERMINAL || 'C:\\Program Files\\MetaTrader 5\\terminal64.exe';
  if (!existsSync(terminal)) throw new Error('The configured MetaTrader 5 terminal was not found.');
  const image = basename(terminal);
  const check = spawnSync('tasklist.exe', ['/FI', `IMAGENAME eq ${image}`, '/FO', 'CSV', '/NH'], {
    encoding: 'utf8', windowsHide: true,
  });
  if (check.status !== 0) throw new Error('Could not check whether MetaTrader 5 is running.');
  if (check.stdout.trim().toLowerCase().startsWith(`"${image.toLowerCase()}"`)) {
    console.log('[VORNIX MONITOR] MetaTrader 5 is already open.');
    return;
  }
  console.log('[VORNIX MONITOR] Opening MetaTrader 5 desktop.');
  const terminalProcess = spawn(terminal, [], { detached: true, stdio: 'ignore', windowsHide: true });
  terminalProcess.once('error', () => console.error('[VORNIX MONITOR] MetaTrader 5 did not open.'));
  terminalProcess.unref();
}

async function run() {
  if (process.platform !== 'win32') throw new Error('Use this launcher on the Windows MT5 computer.');
  if (!['website', 'monitor', 'telegram', 'telegram-configured', 'port'].includes(role)) throw new Error('Choose website, monitor, telegram or port.');
  setNextEnvironmentMode('development');
  loadEnvConfig(root);
  const configuredPort = process.env.PORT || (process.env.VORNIX_DATABASE_MODE?.trim().toLowerCase() === 'neon' ? '3002' : '3000');
  const port = resolveLocalPort([], { PORT: configuredPort });
  if (role === 'port') { console.log(port); return; }
  if (role === 'telegram-configured') { console.log(process.env.TELEGRAM_BOT_TOKEN ? '1' : '0'); return; }
  const url = `http://127.0.0.1:${port}`;
  const env = { ...process.env, VORNIX_API_URL: url, PYTHONUNBUFFERED: '1' };
  if (role === 'monitor' && !existsSync(python)) throw new Error('Set up the MT5 Python environment using agent\\setup.ps1 first.');
  if (role === 'telegram' && !process.env.TELEGRAM_BOT_TOKEN) throw new Error('Set TELEGRAM_BOT_TOKEN before starting the Telegram community worker.');
  if (role === 'website' && await portInUse(port)) throw new Error(`Port ${port} is already in use. The website may already be running.`);

  while (!shutdown.signal.aborted) {
    if (role === 'monitor' || role === 'telegram') {
      await waitForWebsite(url);
      if (shutdown.signal.aborted) break;
      if (role === 'monitor') startTerminalIfNeeded(env);
    } else if (role === 'website' && await portInUse(port)) {
      throw new Error(`Port ${port} is occupied. Close the other server before restarting this website window.`);
    }
    const result = role === 'website'
      ? await runChild('WEBSITE', process.execPath, ['scripts/dev-local.mjs', '--port', String(port)], env)
      : role === 'monitor' ? await runChild('MT5 MONITOR', python, ['agent/agent.py'], env)
      : await runChild('TELEGRAM', process.execPath, ['scripts/telegram-referrals.mjs'], env);
    stopChild();
    if (shutdown.signal.aborted) break;
    if (role === 'monitor' && result.code === 0) {
      throw new Error('Another MT5 monitor is running. Keep its existing window open and close this duplicate.');
    }
    console.error(`[VORNIX ${role.toUpperCase()}] Stopped (${result.detail}). Retrying in 15 seconds.`);
    await wait(15_000, undefined, { signal: shutdown.signal });
  }
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.once(signal, () => {
    console.log(`[VORNIX ${role?.toUpperCase() ?? 'SERVICE'}] Stopping.`);
    shutdown.abort();
    stopChild();
  });
}

try { await run(); }
catch (error) {
  if (!shutdown.signal.aborted) {
    console.error(`[VORNIX] ${error instanceof Error ? error.message : 'Startup failed.'}`);
    process.exitCode = 1;
  }
} finally { stopChild(); }
