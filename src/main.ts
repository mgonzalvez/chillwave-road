import { ChillwaveApp } from './app';

function boot(): void {
  const canvas = document.querySelector<HTMLCanvasElement>('#screen');
  if (!canvas) throw new Error('Missing #screen canvas');
  const app = new ChillwaveApp(canvas);
  app.mount();
}

try {
  boot();
} catch (err) {
  const msg = err instanceof Error ? err.message : String(err);
  document.body.textContent = `Chillwave Road failed to start: ${msg}`;
  throw err;
}