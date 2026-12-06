// Paused-capture harness for the stash-and-diff screensaver identity gate.
// Loads a URL with paused=1 appended (the sim never advances — deterministic
// frames) and screenshots the canvas element.
// Usage: node scripts/paused-shot.mjs --query "clock=fixed&time=12:00&dist=100000" --out shots/base-day.png
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';

const args = process.argv.slice(2);
const getOpt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const query = getOpt('query', '');
const out = getOpt('out', 'shots/paused.png');

function findHeadlessShell() {
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(base)) throw new Error('No playwright browser cache found');
  for (const dir of readdirSync(base)) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-linux64']) {
      const exe = join(base, dir, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('chrome-headless-shell not found');
}

// Random port per run: a stale preview server holding a fixed port would
// silently answer and the capture would come from an old dist (this bit us
// once: a "regression" that was really a week-old server).
const PORT = 4181 + Math.floor(Math.random() * 400);
mkdirSync(join(out, '..'), { recursive: true });
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);

try {
  let up = false;
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) { up = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) throw new Error('preview server did not start');

  const browser = await chromium.launch({ executablePath: findHeadlessShell() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  // paused=1: the sim never advances, so frames are fully deterministic
  // (AGENTS invariant 6 — Space-key pausing leaves a timing-dependent
  // head start and is useless as an identity baseline). The base URL
  // already carries '?', so query params always join with '&'.
  const q = query ? `${query}&paused=1&debug=1` : 'paused=1&debug=1';
  await page.goto(`http://127.0.0.1:${PORT}/?${q}`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  // Self-check: the road must be frozen, or the capture is worthless.
  // (The debug overlay is DOM, not canvas, so it never pollutes the shot.)
  const readDist = async () => {
    const text = await page.textContent('#debug-overlay');
    const m = text.match(/distance\s+(\d+)/);
    return m ? Number(m[1]) : NaN;
  };
  const d0 = await readDist();
  await page.waitForTimeout(500);
  const d1 = await readDist();
  if (d0 !== d1) {
    throw new Error(`capture aborted: sim not paused (distance ${d0} -> ${d1})`);
  }
  // The overlay is DOM on top of the canvas; hide it so record shots are
  // clean (it was only there to prove the sim is frozen).
  await page.addStyleTag({ content: '#debug-overlay { display: none !important; }' });
  const el = await page.$('#screen');
  await el.screenshot({ path: out });
  console.log(`saved ${out}`);
  await browser.close();
} finally {
  cleanup();
}
