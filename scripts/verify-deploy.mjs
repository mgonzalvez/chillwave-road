// Deployment verification (dev tool, not shipped).
// 1. Serves dist/ at a GitHub-Pages-style subpath and at root.
// 2. Loads both, asserting no console errors and a live canvas.
// 3. Scans built assets for any external runtime references.
// Usage: node scripts/verify-deploy.mjs
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, cpSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';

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

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures++;
};

// ---- 1. No external runtime references in built assets -------------------
const assetFiles = [];
for (const dir of ['dist', 'dist/assets']) {
  if (!existsSync(dir)) continue;
  for (const f of readdirSync(dir)) {
    const full = join(dir, f);
    if (statSync(full).isFile()) assetFiles.push(full);
  }
}
const extRe = /https?:\/\/[^\s"'')>]+/g;
let external = [];
for (const f of assetFiles) {
  const text = readFileSync(f, 'utf8');
  for (const m of text.matchAll(extRe)) external.push(`${f}: ${m[0]}`);
}
check('no external URLs in dist assets', external.length === 0, external.join(', '));

// ---- 2. Serve at subpath and root ----------------------------------------
const ROOT = '/tmp/chillwave-deploy-check';
rmSync(ROOT, { recursive: true, force: true });
mkdirSync(join(ROOT, 'chillwave'), { recursive: true });
cpSync('dist', join(ROOT, 'chillwave', 'dist'), { recursive: true });
cpSync('dist', join(ROOT, 'dist'), { recursive: true });

const PORT = 4185;
const server = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: ROOT, stdio: 'ignore' });
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);
for (let i = 0; i < 50; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/dist/`); if (r.ok) break; } catch {}
  await new Promise((r) => setTimeout(r, 200));
}

const browser = await chromium.launch({ executablePath: findShell() });

async function loadAndCheck(url, label, screenshotPath) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('requestfailed', (r) => errors.push(`requestfailed: ${r.url()}`));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const canvasOk = await page.$eval('#screen', (el) => el.width === 384 && el.height === 216);
  check(`${label}: loads with no console errors`, errors.length === 0, errors.join('; '));
  check(`${label}: canvas initialised`, canvasOk);
  if (screenshotPath) await page.screenshot({ path: screenshotPath });
  await page.close();
}

await loadAndCheck(`http://127.0.0.1:${PORT}/chillwave/dist/`, 'subpath', 'shots/deploy-subpath.png');
await loadAndCheck(`http://127.0.0.1:${PORT}/dist/`, 'root', 'shots/deploy-root.png');

await browser.close();
cleanup();
console.log(failures === 0 ? 'deploy verification OK' : 'deploy verification FAILED');
process.exit(failures === 0 ? 0 : 1);