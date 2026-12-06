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
  // Boot error boundary (backlog #7): a missing Canvas 2D context used to
  // leave a blank page plus an uncaught error. Show a readable fallback
  // instead and stop here — no rethrow, so consoles/tests stay clean.
  const msg = err instanceof Error ? err.message : String(err);
  document.body.textContent = '';
  const note = document.createElement('div');
  note.setAttribute('role', 'alert');
  note.style.cssText =
    'margin:0;padding:24px;font:14px/1.5 monospace;color:#e8e8ea;background:#141824;min-height:100vh;';
  note.textContent =
    `Chillwave Road failed to start: ${msg}\n\n` +
    'This page needs a browser with Canvas 2D support.';
  document.body.append(note);
}