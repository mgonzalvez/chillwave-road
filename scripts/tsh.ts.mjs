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
const PORT = 4196;
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch {} });
await new Promise(r => setTimeout(r, 1500));
const browser = await chromium.launch({ executablePath: findShell() });
for (const [name, query] of [
  ['day', '?clock=fixed&time=12:00&dist=20000'],
  ['night', '?clock=fixed&time=22:00&dist=20000'],
  ['day-drive', ''],
]) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${PORT}/${query}`, { waitUntil: 'load' });
  if (name === 'day-drive') {
    await page.waitForTimeout(2500); // let traffic spread into view
    await page.keyboard.press('Space');
  } else {
    await page.waitForTimeout(800);
  }
  await page.waitForTimeout(200);
  await page.screenshot({ path: `shots/p8-${name}.png` });
  console.log(name, errors.length ? 'ERRORS: ' + errors.join(';') : 'clean');
  await ctx.close();
}
await browser.close();
server.kill();
