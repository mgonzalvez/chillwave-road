/**
 * Drone cam unit tests: the top-down view must draw the road ribbon AND the
 * player marker (regression: an early drone build rendered traffic but the
 * player never appeared on the ribbon centre).
 */
import { describe, expect, it } from 'vitest';
import { buildDroneView, paintDrone } from '../src/render/drone';
import type { Palette } from '../src/render/palette';

const PALETTE = {
  groundA: '#111111',
  shoulder: '#222222',
  road: '#333333',
  centerLine: '#444444',
} as unknown as Palette;

interface RecCtx {
  fills: { style: string; x: number; y: number; w: number; h: number }[];
  strokes: number;
}

function stubCtx(): CanvasRenderingContext2D & RecCtx {
  const state: { fillStyle: string } = { fillStyle: '' };
  // The record object IS the returned ctx (closures increment its fields);
  // an Object.assign copy would leave the test reading a frozen 0.
  const rec = {
    fills: [] as RecCtx['fills'],
    strokes: 0,
  } as RecCtx;
  const base = {
    strokeStyle: '',
    lineWidth: 1,
    lineJoin: '',
    lineCap: '',
    lineDashOffset: 0,
    setLineDash: () => undefined,
    save: () => undefined,
    restore: () => undefined,
    translate: () => undefined,
    rotate: () => undefined,
    scale: () => undefined,
    fillRect: (x: number, y: number, w: number, h: number) => {
      rec.fills.push({ style: state.fillStyle, x, y, w, h });
    },
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    stroke: () => {
      rec.strokes++;
    },
  };
  const ctx = Object.assign(rec, base) as unknown as CanvasRenderingContext2D & RecCtx;
  Object.defineProperty(ctx, 'fillStyle', {
    get: () => state.fillStyle,
    set: (v: string) => {
      state.fillStyle = v;
    },
  });
  return ctx;
}

describe('drone cam', () => {
  it('builds a closed world-scale loop, cached per course', () => {
    const v1 = buildDroneView('sunset-sprint');
    const v2 = buildDroneView('sunset-sprint');
    expect(v1).toBe(v2);
    expect(v1.x[v1.n]).toBe(v1.x[0]);
    expect(v1.y[v1.n]).toBe(v1.y[0]);
    // One segment ≈ ROAD.segmentLength world units.
    const d = Math.hypot(v1.x[1] - v1.x[0], v1.y[1] - v1.y[0]);
    expect(d).toBeGreaterThan(200);
    expect(d).toBeLessThan(400);
  });

  it('paints the ribbon and the player marker on the centre', () => {
    const view = buildDroneView('hairpin-hollow');
    const ctx = stubCtx();
    paintDrone(ctx, {
      view,
      playerPos: 30000,
      fleet: [],
      playerColor: '#b03a3a',
      flame: 0,
      palette: PALETTE,
      width: 384,
      height: 216,
    });
    // Road + shoulder + centre-line strokes happened.
    expect(ctx.strokes).toBeGreaterThanOrEqual(3);
    // The player marker is drawn in the player colour at their world
    // position (playerPos 30000 → segment 100; the loop spans ~30k units).
    const player = ctx.fills.filter(
      (f) => f.style === '#b03a3a' && f.w === 280 && f.h === 460,
    );
    expect(player.length).toBeGreaterThanOrEqual(1);
    // Background wash first.
    expect(ctx.fills[0].style).toBe('#111111');
  });

  it('draws traffic markers in vehicle colours', () => {
    const view = buildDroneView('neon-grid');
    const ctx = stubCtx();
    paintDrone(ctx, {
      view,
      playerPos: 1000,
      fleet: [{ cls: 0, color: 0, laneOff: 0.25, pos: 1500 } as never],
      playerColor: '#b03a3a',
      flame: 0,
      palette: PALETTE,
      width: 384,
      height: 216,
    });
    const body = ctx.fills.find((f) => f.w === 280 && f.h === 460 && f.style !== '#b03a3a');
    expect(body).toBeDefined();
  });
});