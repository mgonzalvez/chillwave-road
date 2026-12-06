/**
 * Arcade HUD (v3 Phase 10): SNES-style cluster drawn with fillRects and the
 * 3×5 bitmap font — speedometer, tachometer, top-down route map and the lap
 * strip. Arcade mode only; screensaver rendering is untouched.
 *
 * Performance rule (PLAN_V3 §3): the cluster is painted into one offscreen
 * canvas and rebuilt at ~10 Hz (or immediately when dirty), then blitted
 * once per frame — gauges never cost per-frame rasterisation, and the HUD
 * path performs no allocations (the needle is stepped pixel-by-pixel).
 *
 * The gauge MATH lives at module scope as pure functions so it is
 * unit-testable without a DOM (vitest runs in node).
 */

import { HUD as HUD_CFG } from '../config';
import { formatLapTime } from '../sim/laps';
import { drawText, textWidth } from '../world/font';
import type { CourseRoute } from '../world/courses';

// ---------------------------------------------------------------- pure math

/** World units/s → displayed km/h (full scale = manual top speed). */
export function speedToKph(speed: number): number {
  return Math.max(0, speed * HUD_CFG.kphPerUnit);
}

export interface GearInfo {
  /** 1-based gear index. */
  gear: number;
  /** Pseudo-RPM fraction 0..1 (0.15 idle floor → 1.0 at redline). */
  rpm: number;
}

/**
 * Fake gearbox for feel: the dial is split into equal gear bands; RPM
 * sweeps from an idle floor to redline within each band. Pure and
 * monotonic within a band (tested).
 */
export function gearFor(kph: number): GearInfo {
  const span = HUD_CFG.maxKph / HUD_CFG.gears;
  const clamped = Math.min(Math.max(kph, 0), HUD_CFG.maxKph - 1e-6);
  const gear = Math.min(HUD_CFG.gears, Math.floor(clamped / span) + 1);
  const frac = (clamped - (gear - 1) * span) / span;
  return { gear, rpm: 0.15 + 0.85 * frac };
}

/**
 * Needle angle for a 0..1 fraction: 135° at zero, sweeping 270° clockwise
 * to 405° (= 45°) at full scale — the classic analogue-gauge wedge.
 */
export function needleAngle(frac: number): number {
  const f = Math.max(0, Math.min(1, frac));
  return ((135 + 270 * f) * Math.PI) / 180;
}

// ------------------------------------------------------------------- canvas

export interface HudState {
  /** Rounded km/h for the digital readout. */
  kph: number;
  gear: number;
  rpm: number;
  /** 1-based current lap number. */
  lap: number;
  /** Seconds in the current lap. */
  lapTime: number;
  bestLap: number | null;
  /** Route progress 0..1 for the map dot. */
  mapProgress: number;
  /** Course name, labelled under the map inset. */
  courseName: string;
  /** Race position and field size (arcade rivals). */
  pos: number;
  field: number;
}

const PANEL_BG = '#0a0e16';
const PANEL_FG = '#e8e6da';
const PANEL_ACCENT = '#ffd27a';
const NEEDLE = '#ff5a4a';
const MAP_LINE = '#9fb3c8';

/** Rebuild interval: 10 Hz is smooth for needles/dot and cheap. */
const REBUILD_INTERVAL = 0.1;

export class Hud {
  readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly width: number;
  private readonly height: number;
  private map: CourseRoute['map'] | null;
  private showSpeedo = true;
  private showTacho = true;
  private showMap = true;
  private acc = REBUILD_INTERVAL; // first update redraws immediately
  private dirty = true;
  private state: HudState | null = null;

  constructor(width: number, height: number, map: CourseRoute['map'] | null) {
    this.width = width;
    this.height = height;
    this.map = map;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;
  }

  setMap(map: CourseRoute['map'] | null): void {
    this.map = map;
    this.markDirty();
  }

  setVisibility(speedo: boolean, tacho: boolean, map: boolean): void {
    if (this.showSpeedo !== speedo || this.showTacho !== tacho || this.showMap !== map) {
      this.markDirty();
    }
    this.showSpeedo = speedo;
    this.showTacho = tacho;
    this.showMap = map;
  }

  /** Force a rebuild on the next update (settings changed, mode switch…). */
  markDirty(): void {
    this.dirty = true;
  }

  /** Feed the latest state; repaints the offscreen canvas at ~10 Hz. */
  update(state: HudState, dt: number): void {
    this.state = state;
    this.acc += Math.max(0, dt);
    if (this.dirty || this.acc >= REBUILD_INTERVAL) {
      this.redraw();
      this.dirty = false;
      this.acc = 0;
    }
  }

  private redraw(): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);
    const s = this.state;
    if (!s) return;

    if (this.showMap) this.paintMapPanel(s);
    if (this.showSpeedo) this.paintSpeedo(s);
    if (this.showTacho) this.paintTacho(s);
    this.paintLapStrip(s);
  }

  /** Panel helper: translucent dark plate with a 1px light border. */
  private panel(x: number, y: number, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.globalAlpha = 0.62;
    ctx.fillStyle = PANEL_BG;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = '#3a4152';
    ctx.fillRect(x, y, w, 1);
    ctx.fillRect(x, y + h - 1, w, 1);
    ctx.fillRect(x, y, 1, h);
    ctx.fillRect(x + w - 1, y, 1, h);
    ctx.globalAlpha = 1;
  }

  /** Pixel needle: stepped 1px plot, no transforms, no allocation. */
  private needle(cx: number, cy: number, angle: number, len: number, color: string): void {
    const ctx = this.ctx;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.fillStyle = color;
    for (let i = 2; i <= len; i++) {
      ctx.fillRect(Math.round(cx + cos * i), Math.round(cy + sin * i), 1, 1);
    }
  }

  /** Tick ring: `ticks` marks around the dial wedge, every 4th longer. */
  private tickRing(cx: number, cy: number, r: number, ticks: number, color: string): void {
    const ctx = this.ctx;
    ctx.fillStyle = color;
    for (let i = 0; i < ticks; i++) {
      const a = needleAngle(i / (ticks - 1));
      const len = i % 4 === 0 ? 4 : 2;
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      ctx.fillRect(x - 1, y - 1, len === 4 ? 2 : 1, len === 4 ? 2 : 1);
      // Inner mark toward the hub keeps the wedge readable at 54 px.
      const ix = Math.round(cx + Math.cos(a) * (r - len));
      const iy = Math.round(cy + Math.sin(a) * (r - len));
      ctx.fillRect(ix, iy, 1, 1);
    }
  }

  private paintSpeedo(s: HudState): void {
    const ctx = this.ctx;
    const x = 4;
    const y = this.height - 58;
    this.panel(x, y, 54, 54);
    const cx = x + 27;
    const cy = y + 26;
    this.tickRing(cx, cy, 22, 13, PANEL_FG);
    // Redline hint: last wedge segment tinted.
    this.needle(cx, cy, needleAngle(Math.min(1, s.kph / HUD_CFG.maxKph)), 19, NEEDLE);
    ctx.fillStyle = PANEL_FG;
    ctx.fillRect(cx - 1, cy - 1, 3, 3); // hub
    const label = String(Math.round(s.kph));
    drawText(ctx, Math.round(cx - textWidth(label) / 2), y + 44, label, PANEL_ACCENT);
  }

  private paintTacho(s: HudState): void {
    const ctx = this.ctx;
    const x = this.width - 58;
    const y = this.height - 58;
    this.panel(x, y, 54, 54);
    const cx = x + 27;
    const cy = y + 26;
    this.tickRing(cx, cy, 22, 9, PANEL_FG);
    // Redline zone: ticks past 80% drawn in needle red.
    this.tickRingRedline(cx, cy, 22);
    this.needle(cx, cy, needleAngle(s.rpm), 19, NEEDLE);
    ctx.fillStyle = PANEL_FG;
    ctx.fillRect(cx - 1, cy - 1, 3, 3); // hub
    const gear = `G${s.gear}`;
    drawText(ctx, Math.round(cx - textWidth(gear) / 2), y + 44, gear, PANEL_ACCENT);
  }

  private tickRingRedline(cx: number, cy: number, r: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = NEEDLE;
    for (let i = 7; i <= 8; i++) {
      const a = needleAngle(i / 8);
      const x = Math.round(cx + Math.cos(a) * r);
      const y = Math.round(cy + Math.sin(a) * r);
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  }

  private paintMapPanel(s: HudState): void {
    const ctx = this.ctx;
    const w = 78;
    const h = 72;
    const x = this.width - w - 4;
    const y = 4;
    this.panel(x, y, w, h);
    if (!this.map) return;
    const pad = 7;
    const iw = w - pad * 2;
    const ih = h - pad * 2 - 9; // leave a name band at the bottom
    const pts = this.map.points;
    const n = this.map.count;
    // Polyline: every 2nd point is plenty at this size; y is flipped so
    // "forward" reads upward in the inset.
    ctx.fillStyle = MAP_LINE;
    const step = 2;
    for (let i = 0; i < n - step; i += step) {
      const x0 = x + pad + Math.round(pts[i * 2] * iw);
      const y0 = y + pad + Math.round((1 - pts[i * 2 + 1]) * ih);
      const x1 = x + pad + Math.round(pts[(i + step) * 2] * iw);
      const y1 = y + pad + Math.round((1 - pts[(i + step) * 2 + 1]) * ih);
      // Bresenham-ish 1px plot (short segments; no allocation).
      const dx = Math.abs(x1 - x0);
      const dy = -Math.abs(y1 - y0);
      const sx = x0 < x1 ? 1 : -1;
      const sy = y0 < y1 ? 1 : -1;
      let err = dx + dy;
      let px = x0;
      let py = y0;
      for (;;) {
        ctx.fillRect(px, py, 1, 1);
        if (px === x1 && py === y1) break;
        const e2 = 2 * err;
        if (e2 >= dy) {
          err += dy;
          px += sx;
        }
        if (e2 <= dx) {
          err += dx;
          py += sy;
        }
      }
    }
    // Start/finish marker at the seam point: 2×2 checker.
    const sx = x + pad + Math.round(pts[0] * iw);
    const sy = y + pad + Math.round((1 - pts[1]) * ih);
    ctx.fillStyle = PANEL_FG;
    ctx.fillRect(sx - 1, sy - 1, 1, 1);
    ctx.fillRect(sx, sy, 1, 1);
    ctx.fillStyle = '#15161c';
    ctx.fillRect(sx, sy - 1, 1, 1);
    ctx.fillRect(sx - 1, sy, 1, 1);
    // Car dot: route progress → polyline index.
    const idx = Math.min(
      n - 1,
      Math.floor(((s.mapProgress % 1) + 1) % 1 * (n - 1)),
    );
    const dotX = x + pad + Math.round(pts[idx * 2] * iw);
    const dotY = y + pad + Math.round((1 - pts[idx * 2 + 1]) * ih);
    ctx.fillStyle = NEEDLE;
    ctx.fillRect(dotX - 1, dotY - 1, 3, 3);
    // Course name band under the circuit.
    const name = s.courseName.toUpperCase();
    drawText(ctx, Math.round(x + (w - textWidth(name)) / 2), y + h - 9, name, PANEL_ACCENT);
  }

  private paintLapStrip(s: HudState): void {
    const posText = s.field > 1 ? `POS ${s.pos}/${s.field}` : '';
    const lapText = `LAP ${s.lap}`;
    const timeText = formatLapTime(s.lapTime);
    const bestText = `BEST ${formatLapTime(s.bestLap)}`;
    const gap = 6;
    const w =
      (posText ? textWidth(posText) + gap : 0) +
      textWidth(lapText) + gap + textWidth(timeText) + gap + textWidth(bestText) + 10;
    const x = Math.round((this.width - w) / 2);
    const y = 4;
    this.panel(x, y, w, 13);
    let cx = x + 5;
    const cy = y + 4;
    if (posText) {
      drawText(this.ctx, cx, cy, posText, NEEDLE);
      cx += textWidth(posText) + gap;
    }
    drawText(this.ctx, cx, cy, lapText, PANEL_FG);
    cx += textWidth(lapText) + gap;
    drawText(this.ctx, cx, cy, timeText, PANEL_FG);
    cx += textWidth(timeText) + gap;
    drawText(this.ctx, cx, cy, bestText, PANEL_ACCENT);
  }
}
