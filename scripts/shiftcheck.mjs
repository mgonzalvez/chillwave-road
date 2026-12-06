import { spawn } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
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
const PORT = 4181;
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch {} });
await new Promise(r => setTimeout(r, 1500));
const browser = await chromium.launch({ executablePath: findShell() });
const page = await browser.newPage();
// Parallax sway gate: |cityShift| must stay gentle (<= 40px on a 384px
// screen) everywhere, including course seams where designed loops corner.
const BOUND = 40;
let worst = 0;
for (const dist of [0, 20000, 30000, 40000, 60000, 80000, 100000, 120000, 150000, 153500, 153599]) {
  await page.goto(`http://127.0.0.1:${PORT}/?debug=1&dist=${dist}`, { waitUntil: 'load' });
  await page.waitForTimeout(250);
  const text = await page.textContent('#debug-overlay');
  const m = text.match(/cityShift\s+(-?[\d.]+)px/);
  const v = m ? Math.abs(Number(m[1])) : NaN;
  worst = Math.max(worst, v || 0);
  console.log(`dist=${String(dist).padStart(6)}  cityShift=${m ? m[1] : '??'}px`);
}
await browser.close();
server.kill();
if (!(worst <= BOUND)) {
  console.error(`FAIL  cityShift sway ${worst}px exceeds ${BOUND}px`);
  process.exit(1);
}
console.log(`shiftcheck OK (worst |cityShift| = ${worst.toFixed(1)}px <= ${BOUND}px)`);
