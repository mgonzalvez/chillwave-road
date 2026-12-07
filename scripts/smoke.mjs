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
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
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
  check('speed slider updates readout', readout.trim().startsWith('2.00'), readout);

  // ---- Phase 5: settings panel, persistence, keyboard, reduced motion ----
  const readStored = async () =>
    JSON.parse((await page.evaluate(() => localStorage.getItem('chillwave-road.settings.v1'))) ?? 'null');

  // 7. S pins the panel open.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(400);
  const pinnedOpacity = await page.$eval('#settings-panel', (el) => getComputedStyle(el).opacity);
  check('S opens and pins the panel', Number(pinnedOpacity) > 0.9, `opacity=${pinnedOpacity}`);

  // 8. Day length select persists.
  await page.selectOption('#settings-panel select[aria-label="Day length"]', '60');
  await page.waitForTimeout(200);
  let stored = await readStored();
  check('day length persists to storage', stored?.dayLengthMinutes === 60, JSON.stringify(stored?.dayLengthMinutes));

  // 9. Stars checkbox persists.
  await page.click('#setting-stars');
  await page.waitForTimeout(200);
  stored = await readStored();
  check('stars toggle persists to storage', stored?.stars === false, JSON.stringify(stored?.stars));

  // 10. CRT toggle adds the body class.
  await page.click('#setting-crt');
  await page.waitForTimeout(200);
  const crtOn = await page.evaluate(() => document.body.classList.contains('crt'));
  check('CRT toggle applies body.crt', crtOn);
  await page.click('#setting-crt');

  // 11. Escape closes the pinned panel.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  const closedOpacity = await page.$eval('#settings-panel', (el) => getComputedStyle(el).opacity);
  check('Escape closes the panel', Number(closedOpacity) === 0, `opacity=${closedOpacity}`);

  // 12. Settings survive a reload.
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(600);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(400);
  const starsAfterReload = await page.$eval('#setting-stars', (el) => el.checked);
  const dayLenAfterReload = await page.$eval(
    '#settings-panel select[aria-label="Day length"]',
    (el) => el.value,
  );
  check('stars setting survives reload', starsAfterReload === false, String(starsAfterReload));
  check('day length survives reload', dayLenAfterReload === '60', dayLenAfterReload);

  // 13. Reduced motion: still scene + opt-in note, then resume works.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  const rmDist0 = await readDistance();
  await page.waitForTimeout(600);
  const rmDist1 = await readDistance();
  check('reduced motion starts paused (still scene)', rmDist0 === rmDist1, `${rmDist0} == ${rmDist1}`);
  const noteVisible = await page.$eval('#settings-panel .rm-note', (el) => !el.hidden);
  check('reduced-motion opt-in note shown', noteVisible);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  await page.click('#settings-panel button');
  await page.waitForTimeout(500);
  const rmDist2 = await readDistance();
  await page.waitForTimeout(500);
  const rmDist3 = await readDistance();
  check('resume opt-in starts motion', rmDist3 > rmDist2, `${rmDist2} -> ${rmDist3}`);
  const noteGone = await page.$eval('#settings-panel .rm-note', (el) => el.hidden);
  check('opt-in note cleared after resume', noteGone);

  // ---- Phase 6: flicker, resize, background-tab resume -------------------
  // 14. Paused frames are pixel-identical (no per-frame rerolls).
  await page.emulateMedia({ reducedMotion: null });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
  await page.keyboard.press('Space'); // pause
  await page.waitForTimeout(400);
  const box = await page.$eval('#screen', (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  });
  // Clip the canvas centre: the debug overlay sits over the top-left corner.
  const clip = { x: box.x + 200, y: box.y + 200, width: box.width - 400, height: box.height - 400 };
  const frameA = await page.screenshot({ clip });
  await page.waitForTimeout(700);
  const frameB = await page.screenshot({ clip });
  check('paused frames pixel-identical (no flicker)', Buffer.compare(frameA, frameB) === 0);
  await page.keyboard.press('Space'); // resume

  // 14b. Canvas CONTENT check: trees must actually paint pixels (guards the
  // sprite-wipe class of bug end-to-end, not just draw calls).
  await page.goto(`http://127.0.0.1:${PORT}/?debug=1&clock=fixed&time=12:00&dist=20000`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const canopyPixels = await page.evaluate(() => {
    const ctx = document.querySelector('#screen').getContext('2d');
    const img = ctx.getImageData(10, 108, 80, 108).data;
    let count = 0;
    for (let i = 0; i < img.length; i += 4) {
      // day canopy #3f7a44 with tolerance
      if (Math.abs(img[i] - 63) <= 8 && Math.abs(img[i + 1] - 122) <= 8 && Math.abs(img[i + 2] - 68) <= 8) count++;
    }
    return count;
  });
  check('tree pixels present on canvas (content check)', canopyPixels > 10, `canopy px=${canopyPixels}`);

  // 14c. Traffic presence: after a few seconds of driving several vehicles
  // must be drawn (guards seed / recycle / LOD-clamp regressions end-to-end).
  await page.goto(`http://127.0.0.1:${PORT}/?debug=1&clock=fixed&time=12:00&dist=40000`, { waitUntil: 'load' });
  await page.waitForTimeout(3000);
  const drawnVehicles = await page.evaluate(() => (window.__cwrVehicles || []).length);
  check('traffic presence: vehicles drawn after drive', drawnVehicles >= 3, `drawn=${drawnVehicles}`);

  // 15. Resize keeps aspect + logical resolution.
  await page.setViewportSize({ width: 1024, height: 768 }); // 4:3
  await page.waitForTimeout(300);
  let canvasBox = await page.$eval('#screen', (el) => ({
    w: el.width, h: el.height, sw: el.style.width, sh: el.style.height,
  }));
  let ratio = parseFloat(canvasBox.sw) / parseFloat(canvasBox.sh);
  check('4:3 viewport: logical res + 16:9 fit', canvasBox.w === 384 && canvasBox.h === 216 && Math.abs(ratio - 16 / 9) < 0.01, `${canvasBox.sw}x${canvasBox.sh}`);
  await page.setViewportSize({ width: 2560, height: 1080 }); // ultrawide
  await page.waitForTimeout(300);
  canvasBox = await page.$eval('#screen', (el) => ({ sw: el.style.width, sh: el.style.height }));
  ratio = parseFloat(canvasBox.sw) / parseFloat(canvasBox.sh);
  check('ultrawide viewport: 16:9 fit', Math.abs(ratio - 16 / 9) < 0.01, `${canvasBox.sw}x${canvasBox.sh}`);
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(300);

  // 16. Background tab: resume must not teleport the road.
  const bgPage = await context.newPage();
  await bgPage.goto(`http://127.0.0.1:${PORT}/?debug=1`, { waitUntil: 'load' });
  await bgPage.bringToFront();
  await bgPage.waitForTimeout(1200);
  await page.bringToFront();
  await page.waitForTimeout(150);
  const bt0 = await readDistance();
  await page.waitForTimeout(400); // generous window: rAF starves under load
  const bt1 = await readDistance();
  const delta = bt1 - bt0;
  // ~400 ms at the persisted speed ≈ 2–6k units; counting the 1.2 s hidden
  // period would add ≥ 12k.
  check('background-tab resume does not teleport road', delta > 300 && delta < 9000, `delta=${delta} over ~400ms`);
  await bgPage.close();

  // ---- Phase 10: arcade HUD, laps, finish furniture -----------------------
  // 17. Arcade mode: HUD drawn + lap counted across the seam. Rotation is
  // pinned off here: with auto, the seam crossing advances the track and
  // re-anchors laps (that path has its own gate below).
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=153200&rot=off`, { waitUntil: 'load' });
  await page.waitForTimeout(1500);
  const lapState = await page.evaluate(() => window.__cwrLaps);
  check('arcade: lap counts across the seam', lapState && lapState.laps >= 1, JSON.stringify({ laps: lapState?.laps }));
  const hudArcade = await page.evaluate(() => window.__cwrHud);
  check('arcade: HUD drawn', hudArcade && hudArcade.drawn === true, JSON.stringify(hudArcade));

  // 18. HUD content check: the speedometer panel must visibly change the
  // frame (differential vs screensaver at the same paused distance — an
  // absolute color probe can't see through the 62%-alpha panel blend).
  const speedoRegion = async () => page.evaluate(() => {
    const ctx = document.querySelector('#screen').getContext('2d');
    return Array.from(ctx.getImageData(4, 158, 54, 54).data);
  });
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=60000&paused=1`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const speedoArcade = await speedoRegion();
  await page.goto(`http://127.0.0.1:${PORT}/?clock=fixed&time=12:00&dist=60000&paused=1`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const speedoPlain = await speedoRegion();
  let hudDiff = 0;
  for (let i = 0; i < speedoArcade.length; i += 4) {
    if (
      Math.abs(speedoArcade[i] - speedoPlain[i]) > 8 ||
      Math.abs(speedoArcade[i + 1] - speedoPlain[i + 1]) > 8 ||
      Math.abs(speedoArcade[i + 2] - speedoPlain[i + 2]) > 8
    ) hudDiff++;
  }
  check('arcade: speedometer panel painted (content check)', hudDiff > 800, `changed px=${hudDiff}/2916`);

  // 19. Finish furniture: the checkered band + gantry add dark pixels at
  // the seam (differential vs screensaver at the same distance — the noon
  // lane lines are near-white, so absolute light counts prove nothing).
  const countDark = async () => page.evaluate(() => {
    const ctx = document.querySelector('#screen').getContext('2d');
    // Band region: seam ~3600 units ahead projects to rows ~139-145, road
    // ~106px wide centred on x=192; the gantry banner sits just above.
    const img = ctx.getImageData(100, 128, 184, 28).data;
    let dark = 0;
    for (let i = 0; i < img.length; i += 4) {
      if (img[i] < 40 && img[i + 1] < 40 && img[i + 2] < 48) dark++;
    }
    return dark;
  });
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=150000&paused=1`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const darkArcade = await countDark();
  await page.goto(`http://127.0.0.1:${PORT}/?clock=fixed&time=12:00&dist=150000&paused=1`, { waitUntil: 'load' });
  await page.waitForTimeout(700);
  const darkScreen = await countDark();
  check('arcade: finish furniture visible at the seam', darkArcade > darkScreen + 150, `arcade=${darkArcade} screensaver=${darkScreen}`);

  // 20. Screensaver mode: HUD stays hidden (v2-locked view).
  await page.goto(`http://127.0.0.1:${PORT}/?clock=fixed&time=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(600);
  const hudOff = await page.evaluate(() => window.__cwrHud);
  check('screensaver: HUD hidden', hudOff && hudOff.drawn === false, JSON.stringify(hudOff));

  // 21. HUD toggles persist and hide outside arcade mode.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  const hudSectionHidden = await page.$eval('#settings-panel .hud-section', (el) => el.hidden);
  check('HUD section hidden in screensaver mode', hudSectionHidden === true);
  await page.selectOption('#settings-panel select[aria-label="Drive mode"]', 'arcade');
  await page.waitForTimeout(300);
  const hudSectionShown = await page.$eval('#settings-panel .hud-section', (el) => el.hidden);
  check('HUD section visible in arcade mode', hudSectionShown === false);
  await page.click('#setting-hudMap');
  await page.waitForTimeout(200);
  const storedHud = await readStored();
  check('HUD toggle persists to storage', storedHud?.hudMap === false, JSON.stringify(storedHud?.hudMap));
  await page.click('#setting-hudMap'); // restore for later runs

  // ---- Phase 11: rivals, position, courses ------------------------------
  // Position reference gate: on a fresh grid the player is P1. The grid
  // and the counter share the nose reference (travelDistance + PLAYER_Z),
  // so a paused capture is deterministic — unpaused, rivals drive off the
  // stationary player within ~0.2 s and the order legitimately changes.
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&paused=1`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const gridPos = await page.evaluate(() => window.__cwrHud);
  check('arcade: player starts P1 on the grid', gridPos && gridPos.pos === 1 && gridPos.field === 5, JSON.stringify(gridPos));

  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=20000`, { waitUntil: 'load' });
  // Sample early: at speed the grid rivals fall behind the camera within
  // half a second, so the tag check has to catch them in the near window.
  await page.waitForTimeout(300);
  const namedVehicles = await page.evaluate(() => (window.__cwrVehicles || []).filter((v) => v.name).length);
  check('arcade: rival name tags drawn', namedVehicles >= 1, `named=${namedVehicles}`);
  await page.waitForTimeout(2200);
  const raceState = await page.evaluate(() => window.__cwrHud);
  check('arcade: position counter populated', raceState && raceState.field === 5 && raceState.pos >= 1 && raceState.pos <= 5, JSON.stringify(raceState));
  check('arcade: player reaches cruise (no leader-match deadlock)', raceState && raceState.kph > 100, `kph=${raceState?.kph}`);

  // ---- Phase 13.3: track rotation (arcade fires on the lap seam) --------
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(500);
  const rot0 = await page.evaluate(() => window.__cwrHud);
  check('rotation: QA exposes course + route length', !!rot0 && !!rot0.courseId && rot0.routeLength > 10000, JSON.stringify(rot0));
  // Park just short of the seam and drive through it: the lap crossing must
  // advance the track (offset 1), re-anchor laps, and re-form the grid.
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=${Math.round(rot0.routeLength - 2500)}`, { waitUntil: 'load' });
  await page.waitForTimeout(4000);
  const rot1 = await page.evaluate(() => window.__cwrHud);
  check('rotation: lap seam advances the track', !!rot1 && rot1.courseId !== rot0.courseId && rot1.lap === 1, JSON.stringify({ before: rot0?.courseId, after: rot1?.courseId, lap: rot1?.lap }));

  // ---- Nitro (arcade only): hold fires the bottle, drains, refills ----
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const nitroVisible = await page.$eval('#nitro-btn', (el) => el.hidden);
  check('nitro: bottle button visible in arcade', nitroVisible === false);
  // The bottle is always visible while the panel auto-hides: it must never
  // overlap the settings panel's bottom-right corner (regression guard).
  const bottleOverPanel = await page.evaluate(() => {
    const n = document.querySelector('#nitro-btn').getBoundingClientRect();
    const p = document.querySelector('#settings-panel').getBoundingClientRect();
    return !(n.right < p.left || p.right < n.left || n.bottom < p.top || p.bottom < n.top);
  });
  check('nitro: bottle does not overlap the settings panel', bottleOverPanel === false);
  // Relative gate: same warm-up without nitro, then with — the persisted
  // speed multiplier makes absolute kph thresholds meaningless. Sample the
  // MAX kph within each window: a single end-of-window sample can land on a
  // traffic brake or corner easing and fail the gate even when the boost
  // demonstrably fired (observed base=361 boost=93 flake).
  const maxKph = async (ms) => {
    let max = 0;
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      const k = await page.evaluate(() => window.__cwrHud.kph);
      if (k > max) max = k;
      await page.waitForTimeout(100);
    }
    return max;
  };
  const kphBase = await maxKph(2100);
  await page.keyboard.down('n');
  const kphBoost = await maxKph(2500);
  const n1 = await page.evaluate(() => ({ ...window.__cwrNitro }));
  await page.keyboard.up('n');
  check('nitro: hold fires + drains', n1.active === true && n1.charge < 0.95, JSON.stringify(n1));
  // Nitro target is cruise ×1.3; 1.1 keeps margin for one brake event while
  // still failing when the boost never reaches the wheels.
  check('nitro: boost out-accelerates cruise', kphBoost > kphBase * 1.1, `base=${kphBase} boost=${kphBoost}`);
  await page.waitForTimeout(1200);
  const n2 = await page.evaluate(() => window.__cwrNitro);
  check('nitro: release cuts + refills', n2.active === false && n2.charge > n1.charge, JSON.stringify({ before: +n1.charge.toFixed(3), after: +n2.charge.toFixed(3) }));
  await page.goto(`http://127.0.0.1:${PORT}/?mode=screensaver&clock=fixed&time=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  const nitroHiddenSS = await page.$eval('#nitro-btn', (el) => el.hidden);
  check('nitro: bottle hidden in screensaver', nitroHiddenSS === true);

  // Course select persists and changes the route.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  await page.selectOption('#settings-panel select[aria-label="Course"]', 'neon-grid');
  await page.waitForTimeout(200);
  const storedCourse = await readStored();
  check('course choice persists to storage', storedCourse?.course === 'neon-grid', JSON.stringify(storedCourse?.course));

  // ---- Phase 11: weather content checks (differential vs clear) ---------
  const skyRegion = async (url) => {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    return page.evaluate(() => {
      const ctx = document.querySelector('#screen').getContext('2d');
      return Array.from(ctx.getImageData(0, 88, 384, 44).data);
    });
  };
  // Fixed baseline: screensaver + paused so persisted arcade mode /
  // sim motion can never leak into the comparison.
  const clearPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000`);
  const rainPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000&weather=rain`);
  const fogPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000&weather=fog`);
  let rainDiff = 0;
  let fogDiff = 0;
  for (let i = 0; i < clearPx.length; i += 4) {
    if (Math.abs(clearPx[i] - rainPx[i]) > 10 || Math.abs(clearPx[i + 1] - rainPx[i + 1]) > 10) rainDiff++;
    if (Math.abs(clearPx[i] - fogPx[i]) > 10 || Math.abs(clearPx[i + 2] - fogPx[i + 2]) > 10) fogDiff++;
  }
  check('weather: rain streaks change the frame', rainDiff > 50, `px=${rainDiff}`);
  check('weather: fog changes the horizon', fogDiff > 2000, `px=${fogDiff}`);

  // ---- Themes: differential vs default + persistence + body tag ----
  const cyberPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000&theme=cyberpunk`);
  const retroPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000&theme=retro`);
  const neonPx = await skyRegion(`http://127.0.0.1:${PORT}/?mode=screensaver&paused=1&clock=fixed&time=12:00&dist=60000&theme=neon`);
  let cyberDiff = 0;
  let retroDiff = 0;
  let neonDiff = 0;
  for (let i = 0; i < clearPx.length; i += 4) {
    if (Math.abs(cyberPx[i] - clearPx[i]) > 8) cyberDiff++;
    if (Math.abs(retroPx[i] - clearPx[i]) > 8) retroDiff++;
    if (Math.abs(neonPx[i] - clearPx[i]) > 8) neonDiff++;
  }
  check('theme: cyberpunk changes the frame', cyberDiff > 5000, `px=${cyberDiff}`);
  check('theme: retro changes the frame', retroDiff > 5000, `px=${retroDiff}`);
  check('theme: neon changes the frame', neonDiff > 5000, `px=${neonDiff}`);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  await page.selectOption('#settings-panel select[aria-label="Color theme"]', 'retro');
  await page.waitForTimeout(200);
  const storedTheme = await readStored();
  check('theme choice persists to storage', storedTheme?.theme === 'retro', JSON.stringify(storedTheme?.theme));
  const bodyTheme = await page.evaluate(() => document.body.dataset.theme);
  check('theme sets body[data-theme]', bodyTheme === 'retro', String(bodyTheme));
  await page.selectOption('#settings-panel select[aria-label="Color theme"]', 'chillwave');

  // ---- Camera rigs: each mode re-frames the arcade frame ----
  const framePx = async (url) => {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(600);
    return page.evaluate(() => {
      const ctx = document.querySelector('#screen').getContext('2d');
      return Array.from(ctx.getImageData(0, 0, 384, 216).data);
    });
  };
  const chasePx = await framePx(`http://127.0.0.1:${PORT}/?mode=arcade&paused=1&clock=fixed&time=12:00&dist=60000`);
  const heliPx = await framePx(`http://127.0.0.1:${PORT}/?mode=arcade&paused=1&clock=fixed&time=12:00&dist=60000&cam=heli`);
  const trackPx = await framePx(`http://127.0.0.1:${PORT}/?mode=arcade&paused=1&clock=fixed&time=12:00&dist=60000&cam=trackside`);
  const dronePx = await framePx(`http://127.0.0.1:${PORT}/?mode=arcade&paused=1&clock=fixed&time=12:00&dist=60000&cam=drone`);
  let heliDiff = 0;
  let trackDiff = 0;
  let droneDiff = 0;
  for (let i = 0; i < chasePx.length; i += 4) {
    if (Math.abs(heliPx[i] - chasePx[i]) > 8) heliDiff++;
    if (Math.abs(trackPx[i] - chasePx[i]) > 8) trackDiff++;
    if (Math.abs(dronePx[i] - chasePx[i]) > 8) droneDiff++;
  }
  check('camera: heli changes the frame', heliDiff > 5000, `px=${heliDiff}`);
  check('camera: trackside changes the frame', trackDiff > 5000, `px=${trackDiff}`);
  check('camera: drone changes the frame', droneDiff > 5000, `px=${droneDiff}`);

  // ---- Car customisation: colour + plate persist and repaint ----
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(300);
  await page.selectOption('#settings-panel select[aria-label="Car colour"]', '#4aa06a');
  await page.waitForTimeout(200);
  await page.fill('#setting-plate', 'test plate');
  await page.waitForTimeout(200);
  const storedCar = await readStored();
  check('car colour persists to storage', storedCar?.carColor === '#4aa06a', JSON.stringify(storedCar?.carColor));
  check('plate sanitises + persists', storedCar?.plateText === 'TEST PL', JSON.stringify(storedCar?.plateText));
  const mintPx = await framePx(`http://127.0.0.1:${PORT}/?mode=arcade&paused=1&clock=fixed&time=12:00&dist=60000`);
  let carDiff = 0;
  for (let i = 0; i < chasePx.length; i += 4) {
    if (Math.abs(mintPx[i] - chasePx[i]) > 8) carDiff++;
  }
  check('car colour repaints the frame', carDiff > 200, `px=${carDiff}`);
  await page.evaluate(() => {
    localStorage.setItem('chillwave-road.settings.v1', JSON.stringify({ ...JSON.parse(localStorage.getItem('chillwave-road.settings.v1') || '{}'), carColor: '#b03a3a', plateText: 'PNP4LYF' }));
  });
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  // selectOption leaves focus on the select and the 's' guard ignores it —
  // blur first so the panel actually closes before the a11y section runs.
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');

  // ---- a11y: canvas label + panel focus management ----
  const canvasLabel = await page.getAttribute('#screen', 'aria-label');
  check('a11y: canvas has a descriptive label', !!canvasLabel && canvasLabel.length > 20);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(150);
  const focusedInPanel = await page.evaluate(() => {
    const el = document.activeElement;
    return (
      !!el &&
      document.querySelector('#settings-panel')?.contains(el) === true &&
      ['SELECT', 'INPUT', 'BUTTON'].includes(el.tagName)
    );
  });
  check('a11y: opening the panel moves focus into it', focusedInPanel);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  const focusBack = await page.evaluate(
    () => document.activeElement === document.querySelector('#screen'),
  );
  check('a11y: Escape returns focus to the canvas', focusBack);

  // ---- boot error boundary: no Canvas 2D -> readable fallback, no crash ----
  const ctx2 = await browser.newContext({ viewport: { width: 800, height: 600 } });
  const page2 = await ctx2.newPage();
  const errs2 = [];
  page2.on('pageerror', (e) => errs2.push(String(e)));
  await page2.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (id, ...rest) {
      if (id === '2d') return null;
      return orig.call(this, id, ...rest);
    };
  });
  await page2.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load' });
  await page2.waitForTimeout(400);
  const bootMsg = await page2.evaluate(() => document.body.textContent || '');
  check(
    'boot: missing Canvas 2D shows a readable fallback',
    /failed to start/i.test(bootMsg),
    bootMsg.slice(0, 60),
  );
  check('boot: fallback does not throw uncaught', errs2.length === 0, errs2.join('; '));
  await ctx2.close();

  // ---- photo mode: clean frame, clock frozen ----
  await page.goto(`http://127.0.0.1:${PORT}/?mode=arcade&clock=fixed&time=12:00&dist=60000`, { waitUntil: 'load' });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('p');
  await page.waitForTimeout(200);
  const photoOn = await page.evaluate(() => ({
    cls: document.body.classList.contains('photo'),
    panelHidden: getComputedStyle(document.querySelector('#settings-panel')).display === 'none',
  }));
  check('photo mode: body class + UI hidden', photoOn.cls && photoOn.panelHidden, JSON.stringify(photoOn));
  await page.keyboard.press('p');
  await page.waitForTimeout(200);
  const photoOff = await page.evaluate(() => document.body.classList.contains('photo'));
  check('photo mode: toggles off', !photoOff);

  // ---- engine audio toggle stays clean (WebAudio in headless) ----
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('s');
  await page.waitForTimeout(200);
  await page.click('#setting-engineAudio');
  await page.waitForTimeout(300);
  const engineStored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('chillwave-road.settings.v1') || '{}').engineAudio === true,
  );
  check('engine audio: toggle persists', engineStored);
  await page.click('#setting-engineAudio');
  await page.waitForTimeout(200);

  // ---- PWA shell: manifest + icons served ----
  const pwa = await page.evaluate(async () => {
    const m = await fetch('manifest.webmanifest');
    const j = m.ok ? await m.json() : null;
    const i192 = await fetch('icons/icon-192.png');
    const sw = await fetch('sw.js');
    return { manifest: m.ok && !!j?.icons?.length, icon: i192.ok, sw: sw.ok };
  });
  check('pwa: manifest + icons + sw served', pwa.manifest && pwa.icon && pwa.sw, JSON.stringify(pwa));

  check('no page errors', errors.length === 0, errors.join('; '));

  await browser.close();
} finally {
  cleanup();
}

process.exit(failures === 0 ? 0 : 1);