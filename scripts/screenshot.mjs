// Screenshot harness for visual verification (dev tool, not shipped).
// Usage: node scripts/screenshot.mjs [--wait ms] [--shots n] [--interval ms] [--debug] [--out dir]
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
const waitMs = Number(getOpt('wait', 1500));
const shots = Number(getOpt('shots', 1));
const intervalMs = Number(getOpt('interval', 1000));
const debug = args.includes('--debug');
const query = getOpt('query', '');
const outDir = getOpt('out', 'shots');

function findHeadlessShell() {
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  if (!existsSync(base)) throw new Error('No playwright browser cache found');
  for (const dir of readdirSync(base)) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    const exe = join(base, dir, 'chrome-headless-shell-mac-arm64', 'chrome-headless-shell');
    if (existsSync(exe)) return exe;
    const exe2 = join(base, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell');
    if (existsSync(exe2)) return exe2;
  }
  throw new Error('chrome-headless-shell executable not found');
}

const PORT = 4179;
mkdirSync(outDir, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore',
});

const cleanup = () => {
  try { server.kill('SIGTERM'); } catch {}
};
process.on('exit', cleanup);

try {
  // Wait for the preview server.
  let up = false;
  for (let i = 0; i < 50; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/`);
      if (res.ok) { up = true; break; }
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) throw new Error('vite preview did not start');

  const browser = await chromium.launch({ executablePath: findHeadlessShell() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const url = `http://127.0.0.1:${PORT}/?${[debug ? 'debug=1' : '', query].filter(Boolean).join('&')}`;
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(waitMs);

  for (let i = 0; i < shots; i++) {
    const file = join(outDir, `shot-${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: file });
    console.log(`saved ${file}`);
    if (i < shots - 1) await page.waitForTimeout(intervalMs);
  }

  if (errors.length) {
    console.error('PAGE ERRORS:\n' + errors.join('\n'));
    process.exitCode = 1;
  }
  await browser.close();
} finally {
  cleanup();
}