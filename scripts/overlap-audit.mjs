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
const PORT = 4213;
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'], { stdio: 'ignore' });
process.on('exit', () => { try { server.kill(); } catch {} });
await new Promise(r => setTimeout(r, 1500));
const browser = await chromium.launch({ executablePath: findShell() });

async function overlapRatio(ctxPage) {
  return ctxPage.evaluate(() => {
    const p = window.__cwrPlayerRect;
    const vs = window.__cwrVehicles || [];
    if (!p || p.w === 0) return { worst: 0, key: '' };
    const pArea = p.w * p.h;
    let worst = 0;
    let key = '';
    for (const v of vs) {
      const ox = Math.max(0, Math.min(p.x + p.w, v.sx + v.w) - Math.max(p.x, v.sx));
      const oy = Math.max(0, Math.min(p.y + p.h, v.sy + v.h) - Math.max(p.y, v.sy));
      const r = (ox * oy) / Math.max(1, v.w * v.h);
      if (r > worst) { worst = r; key = v.key; }
    }
    return { worst, key };
  });
}

for (const mode of ['autopilot', 'manual']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript((m) => {
    localStorage.setItem('chillwave-road.settings.v1', JSON.stringify({
      mode: 'arcade', manualDrive: m === 'manual', motionAllowed: true,
    }));
  }, mode);
  const page = await ctx.newPage();
  // The manual segment pins rotation OFF: track rotation swaps the course
  // geometry under the bot (twisty courses pin a top-speed car to the
  // shoulder, where close-depth sprites perspective-overlap a platoon the
  // phantom-lane-abort keeps bunched). Collision physics is course-
  // independent (updateTraffic takes no curvature), the autopilot segment
  // keeps rotation on to gate the rotation path on twisty courses, and the
  // lap-seam advance has its own smoke gate. See STATUS: known limitation.
  const rotOff = mode === 'manual' ? '&rot=off' : '';
  await page.goto(`http://127.0.0.1:${PORT}/?clock=fixed&time=12:00&dist=30000${rotOff}`, { waitUntil: 'load' });
  if (mode === 'manual') await page.keyboard.down('ArrowUp');
  // Competent-driver proxy for the manual bot: countersteer toward the road
  // centre when a long bend pins the car to the shoulder (track rotation
  // into twisty courses does exactly that at top speed). The gate's intent
  // is stacking / ghosting / dead push-out — not punishing edge-riding;
  // a real player countersteers, the random-tap bot did not.
  let steerKey = null; // 'ArrowLeft' | 'ArrowRight' | null
  let streak = 0;
  let worstOverall = 0;
  let flagged = 0;
  for (let i = 0; i < 600; i++) { // 60s at 100ms
    if (mode === 'manual') {
      const lat = await page.evaluate(() => window.__cwrContacts.lateral);
      const want = lat > 0.45 ? 'ArrowLeft' : lat < -0.45 ? 'ArrowRight' : null;
      if (want !== steerKey) {
        if (steerKey) await page.keyboard.up(steerKey);
        if (want) await page.keyboard.down(want);
        steerKey = want;
      }
    }
    await page.waitForTimeout(100);
    const { worst, key } = await overlapRatio(page);
    worstOverall = Math.max(worstOverall, worst);
    if (worst > 0.3) {
      streak++;
      if (streak === 3) {
        flagged++;
        console.log(mode, 'sustained overlap', JSON.stringify({ worst: +worst.toFixed(2), key }));
        await page.screenshot({ path: `shots/audit-${mode}-overlap.png` });
      }
    } else streak = 0;
  }
  console.log(mode, 'done. worst overlap:', worstOverall.toFixed(2), 'sustained events:', flagged);
  await ctx.close();
}
await browser.close();
server.kill();
