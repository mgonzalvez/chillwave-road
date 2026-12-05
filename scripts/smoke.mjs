// Functional smoke test for Phase 1 controls (dev tool, not shipped).
// Verifies: distance advances, Space pauses/resumes, pointer reveals the
// settings panel, no page errors.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';

function findHeadlessShell() {
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  for (const dir of readdirSync(base)) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-linux64']) {
      const exe = join(base, dir, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('chrome-headless-shell not found');
}

const PORT = 4180;
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
const cleanup = () => { try { server.kill('SIGTERM'); } catch {} };
process.on('exit', cleanup);

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures++;
};

try {
  let up = false;
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/`); if (r.ok) { up = true; break; } } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) throw new Error('preview server did not start');

  const browser = await chromium.launch({ executablePath: findHeadlessShell() });
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

  await page.goto(`http://127.0.0.1:${PORT}/?debug=1`, { waitUntil: 'load' });
  await page.waitForTimeout(800);

  const readDistance = async () => {
    const text = await page.textContent('#debug-overlay');
    const m = text.match(/distance\s+(\d+)/);
    return m ? Number(m[1]) : NaN;
  };

  // 1. Distance advances while playing.
  const d0 = await readDistance();
  await page.waitForTimeout(700);
  const d1 = await readDistance();
  check('distance advances during playback', d1 > d0, `${d0} -> ${d1}`);

  // 2. Space pauses.
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const p0 = await readDistance();
  await page.waitForTimeout(500);
  const p1 = await readDistance();
  check('Space pauses the road', p0 === p1, `${p0} == ${p1}`);

  // 3. Space resumes.
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  const r0 = await readDistance();
  await page.waitForTimeout(500);
  const r1 = await readDistance();
  check('Space resumes the road', r1 > r0, `${r0} -> ${r1}`);

  // 4. Pointer movement reveals the settings panel.
  const panelHidden = await page.$eval('#settings-panel', (el) => getComputedStyle(el).opacity);
  await page.mouse.move(640, 360);
  await page.waitForTimeout(400);
  const panelShown = await page.$eval('#settings-panel', (el) => getComputedStyle(el).opacity);
  check('panel hidden by default', Number(panelHidden) === 0, `opacity=${panelHidden}`);
  check('panel revealed on pointer move', Number(panelShown) > 0.9, `opacity=${panelShown}`);
  await page.screenshot({ path: 'shots/ui-panel.png' });

  // 5. Panel auto-hides after ~3s.
  await page.waitForTimeout(3600);
  const panelGone = await page.$eval('#settings-panel', (el) => getComputedStyle(el).opacity);
  check('panel auto-hides after inactivity', Number(panelGone) === 0, `opacity=${panelGone}`);

  // 6. Speed slider changes the multiplier (readout updates).
  await page.mouse.move(640, 360);
  await page.waitForTimeout(200);
  await page.$eval('#settings-panel input[type=range]', (el) => {
    el.value = '2';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const readout = await page.$eval('#settings-panel .readout', (el) => el.textContent);
  check('speed slider updates readout', readout.trim() === '2.00×', readout);

  check('no page errors', errors.length === 0, errors.join('; '));

  await browser.close();
} finally {
  cleanup();
}

process.exit(failures === 0 ? 0 : 1);