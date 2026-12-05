/**
 * Debug overlay, shown only with ?debug=1. Cheap enough to keep from
 * Phase 1 onward (spec §11 lists it under the render loop requirements).
 */

export interface DebugStats {
  fps: number;
  travelDistance: number;
  speedMultiplier: number;
  segmentsDrawn: number;
  cityShiftPx: number;
  clock: string;
  visibleTraffic: number;
}

export interface DebugOverlay {
  el: HTMLElement;
  update(stats: DebugStats): void;
}

export function createDebugOverlay(): DebugOverlay {
  const el = document.createElement('pre');
  el.id = 'debug-overlay';
  el.hidden = true;

  let lastUpdate = 0;
  const update = (stats: DebugStats): void => {
    const now = performance.now();
    if (now - lastUpdate < 250) return; // ~4 Hz is plenty
    lastUpdate = now;
    el.textContent = [
      `fps        ${stats.fps.toFixed(1)}`,
      `distance   ${stats.travelDistance.toFixed(0)}`,
      `speed      ${stats.speedMultiplier.toFixed(2)}x`,
      `segments   ${stats.segmentsDrawn}`,
      `cityShift  ${stats.cityShiftPx.toFixed(1)}px`,
      `clock      ${stats.clock}`,
      `traffic    ${stats.visibleTraffic}`,
    ].join('\n');
  };

  return { el, update };
}