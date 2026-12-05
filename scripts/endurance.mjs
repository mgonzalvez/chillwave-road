// Endurance harness (dev tool, not shipped). Runs the app for N minutes at
// accelerated settings, sampling fps / heap / distance, and captures
// start/mid/end screenshots. Asserts: distance monotonic (no resets), no
// page errors, and (where available) bounded heap growth.
//
// Usage: node scripts/endurance.mjs [--minutes 3] [--speed 2] [--daylen 3]
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : fallback;
};
const minutes = opt('minutes', 3);
const speed = opt('speed', 2);
const daylen = opt('daylen', 3);

function findShell() {
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  for (const dir of readdirSync(base)) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-linux64']) {
      const exe = join(base, dir, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('no shell');
}

const PORT = 4184;
mkdirSync('shots/endurance', { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);

for (let i = 0; i < 50; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch({ executablePath: findShell() });
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
// Pre-seed accelerated settings before any app code runs.
await context.addInitScript(
  ([s, d]) => {
    localStorage.setItem(
      'chillwave-road.settings.v1',
      JSON.stringify({ speedMultiplier: s, dayLengthMinutes: d, motionAllowed: true }),
    );
  },
  [speed, daylen],
);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

await page.goto(`http://127.0.0.1:${PORT}/?debug=1`, { waitUntil: 'load' });
await page.waitForTimeout(1000);

const sample = async () => {
  const text = await page.textContent('#debug-overlay');
  return {
    fps: Number(text.match(/fps\s+([\d.]+)/)?.[1] ?? -1),
    dist: Number(text.match(/distance\s+(\d+)/)?.[1] ?? -1),
    heap: await page.evaluate(() => performance.memory?.usedJSHeapSize ?? -1),
  };
};

const shots = ['start', 'mid', 'end'];
const totalMs = minutes * 60 * 1000;
const samples = [];
let shotIdx = 0;
const t0 = Date.now();
console.log(`endurance: ${minutes} min at ${speed}x speed, ${daylen}-min day cycle`);
await page.screenshot({ path: `shots/endurance/${shots[shotIdx]}.png` });

while (Date.now() - t0 < totalMs) {
  await page.waitForTimeout(10000);
  const s = await sample();
  samples.push(s);
  const elapsed = (Date.now() - t0) / totalMs;
  if (shotIdx < 2 && elapsed > (shotIdx + 1) / 3) {
    shotIdx++;
    await page.screenshot({ path: `shots/endurance/${shots[shotIdx]}.png` });
  }
  const heapMb = s.heap > 0 ? `${(s.heap / 1048576).toFixed(1)}MB` : 'n/a';
  console.log(`t=${Math.round((Date.now() - t0) / 1000)}s fps=${s.fps.toFixed(1)} dist=${s.dist} heap=${heapMb}`);
}
await page.screenshot({ path: `shots/endurance/${shots[2]}.png` });

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures++;
};

check('distance monotonically increasing (no resets)', samples.every((s, i) => i === 0 || s.dist > samples[i - 1].dist));
check('distance advanced meaningfully', samples.at(-1).dist > 100000, `${samples.at(-1)?.dist}`);
check('no page errors', errors.length === 0, errors.join('; '));
if (samples[0].heap > 0) {
  const growthMb = (samples.at(-1).heap - samples[0].heap) / 1048576;
  check('heap growth bounded (< 40MB)', growthMb < 40, `${growthMb.toFixed(1)}MB`);
} else {
  console.log('SKIP  heap check (performance.memory unavailable)');
}
const minFps = Math.min(...samples.map((s) => s.fps));
check('fps stays playable (> 24)', minFps > 24, `min=${minFps.toFixed(1)}`);

await browser.close();
cleanup();
process.exit(failures === 0 ? 0 : 1);