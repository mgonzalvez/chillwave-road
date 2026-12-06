import { chromium } from 'playwright-core';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
const [src, out, x, y, w, h, scale] = process.argv.slice(2);
function findHeadlessShell() {
  const base = join(homedir(), 'Library/Caches/ms-playwright');
  for (const dir of readdirSync(base)) {
    if (!dir.startsWith('chromium_headless_shell-')) continue;
    for (const sub of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-linux64']) {
      const exe = join(base, dir, sub, 'chrome-headless-shell');
      if (existsSync(exe)) return exe;
    }
  }
  throw new Error('not found');
}
const browser = await chromium.launch({ executablePath: findHeadlessShell() });
const page = await browser.newPage();
await page.setContent(`<body style="margin:0"><canvas id=c width=${w*scale} height=${h*scale}></canvas><script>
const i = new Image();
i.onload = () => {
  const ctx = document.getElementById('c').getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(i, ${x}, ${y}, ${w}, ${h}, 0, 0, ${w*scale}, ${h*scale});
  window.__done = true;
};
i.src = 'data:image/png;base64,${readFileSync(src).toString('base64')}';
</script></body>`);
await page.waitForFunction(() => window.__done);
await (await page.$('#c')).screenshot({ path: out });
console.log('saved', out);
await browser.close();
