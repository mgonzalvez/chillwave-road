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
  /** Player lateral offset (road-half-width fractions) — QA hook. */
  lateral?: number;
  /** Race position and field size (arcade rivals). */
  pos: number;
  field: number;
  /** Transient centred banner (e.g. track rotation), null = none. */
  toast: string | null;
  /** Nitro bottle charge 0..1 (arcade only). */
  nitro: number;
  /** True while the nitro boost is live. */
  boosting: boolean;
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
  private readonly speedoFace: HTMLCanvasElement;
  private readonly tachoFace: HTMLCanvasElement;
  private showSpeedo = true;
  private showTacho = true;
  private showMap = true;
  /** Live-text accent (theme tint); dial faces carry no accent. */
  private accent = PANEL_ACCENT;
  private acc = REBUILD_INTERVAL; // first update redraws immediately
  private dirty = true;
  private state: HudState | null = null;

  constructor(width: number, height: number, map: CourseRoute['map'] | null, accent?: string) {
    this.width = width;
    this.height = height;
    if (accent) this.accent = accent;
    this.map = map;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;
    // Static dial faces (bezel, ticks, numerals, redline) are rasterised
    // once; only needles and digits repaint at 10 Hz.
    this.speedoFace = buildDialFace('speedo');
    this.tachoFace = buildDialFace('tacho');
  }

  setMap(map: CourseRoute['map'] | null): void {
    this.map = map;
    this.markDirty();
  }

  /** Theme switch: retint live HUD text. */
  setAccent(accent: string): void {
    if (this.accent === accent) return;
    this.accent = accent;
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
    this.paintToast(s);
    this.paintNitro(s);
  }

  /** Nitro bottle gauge: label + horizontal charge bar, bottom centre. */
  private paintNitro(s: HudState): void {
    const ctx = this.ctx;
    const label = 'NITRO';
    const lw = textWidth(label);
    const barW = 64;
    const gap = 5;
    const x = Math.round((this.width - (lw + gap + barW)) / 2);
    const y = this.height - 15;
    drawText(ctx, x, y + 2, label, s.boosting ? '#7ef0ff' : PANEL_FG);
    const bx = x + lw + gap;
    this.panel(bx - 2, y - 2, barW + 4, 12);
    const fillW = Math.round((barW - 2) * Math.min(1, Math.max(0, s.nitro)));
    ctx.fillStyle = s.boosting
      ? '#7ef0ff'
      : s.nitro >= 0.12
        ? '#ffd27a'
        : '#ff5a4a';
    ctx.fillRect(bx, y, fillW, 8);
    // Segment ticks so the bar reads as a bottle, not a progress bar.
    ctx.fillStyle = PANEL_BG;
    for (let i = 1; i < 4; i++) {
      ctx.fillRect(bx + Math.round((barW / 4) * i), y, 1, 8);
    }
  }

  /** Transient centred banner over everything (track rotation). */
  private paintToast(s: HudState): void {
    const text = s.toast;
    if (!text) return;
    const ctx = this.ctx;
    const tw = textWidth(text);
    const w = tw + 14;
    const h = 13;
    const x = Math.round((this.width - w) / 2);
    const y = 5;
    this.panel(x, y, w, h);
    drawText(ctx, x + 7, y + 4, text, this.accent);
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

  /** Pixel needle: tapered shaft with a counterweight tail, stepped plots
   *  only (no transforms, no allocation). */
  private needle(cx: number, cy: number, angle: number, len: number, color: string): void {
    const ctx = this.ctx;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    ctx.fillStyle = color;
    // Counterweight tail behind the hub.
    for (let i = 1; i <= 4; i++) {
      ctx.fillRect(Math.round(cx - cos * i), Math.round(cy - sin * i), 2, 2);
    }
    // Tapered shaft: 2px wide near the hub, 1px at the tip.
    for (let i = 2; i <= len; i++) {
      const w = i < 6 ? 2 : 1;
      ctx.fillRect(Math.round(cx + cos * i), Math.round(cy + sin * i), w, w);
    }
    // Hub cap.
    ctx.fillStyle = PANEL_FG;
    ctx.fillRect(cx - 1, cy - 1, 3, 3);
    ctx.fillStyle = '#10141c';
    ctx.fillRect(cx, cy, 1, 1);
  }

  private paintSpeedo(s: HudState): void {
    const ctx = this.ctx;
    const x = 4;
    const y = this.height - 64;
    this.panel(x, y, 56, 60);
    ctx.drawImage(this.speedoFace, x, y);
    const cx = x + 28;
    const cy = y + 27;
    this.needle(cx, cy, needleAngle(Math.min(1, s.kph / HUD_CFG.maxKph)), 17, NEEDLE);
    // Digital window: speed + unit.
    const label = `${Math.round(s.kph)} KM/H`;
    drawText(ctx, Math.round(cx - textWidth(label) / 2), y + 48, label, this.accent);
  }

  private paintTacho(s: HudState): void {
    const ctx = this.ctx;
    const x = this.width - 60;
    const y = this.height - 64;
    this.panel(x, y, 56, 60);
    ctx.drawImage(this.tachoFace, x, y);
    const cx = x + 28;
    const cy = y + 27;
    this.needle(cx, cy, needleAngle(s.rpm), 17, NEEDLE);
    const gear = `GEAR ${s.gear}`;
    drawText(ctx, Math.round(cx - textWidth(gear) / 2), y + 48, gear, this.accent);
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
    drawText(ctx, Math.round(x + (w - textWidth(name)) / 2), y + h - 9, name, this.accent);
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

// ---------------------------------------------------------------- dial face

/**
 * Pre-rendered static dial face: filled disc, bezel rings, glass glare,
 * ticks, numerals, redline arc and the digital window recess. Rasterised
 * once at init so the 10 Hz repaint only blits + draws needles/digits —
 * authentic SNES-cluster looks at zero per-frame cost.
 */
function buildDialFace(kind: 'speedo' | 'tacho'): HTMLCanvasElement {
  const W = 56;
  const H = 60;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');
  ctx.imageSmoothingEnabled = false;
  const cx = 28;
  const cy = 27;

  // Filled dial face.
  ctx.globalAlpha = 0.85;
  ctx.fillStyle = '#10141c';
  for (let dy = -22; dy <= 22; dy++) {
    const w = Math.floor(Math.sqrt(22 * 22 - dy * dy));
    ctx.fillRect(cx - w, cy + dy, 2 * w + 1, 1);
  }
  ctx.globalAlpha = 1;

  // Bezel: outer chrome ring + inner accent ring.
  const ring = (r: number, color: string, alpha = 1): void => {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let a = 0; a < Math.PI * 2; a += 0.008) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * r), Math.round(cy + Math.sin(a) * r), 1, 1);
    }
    ctx.globalAlpha = 1;
  };
  ring(24, '#4a5262');
  ring(23, '#4a5262');
  ring(21, '#262c3a');

  // Glass glare: a faint arc on the upper-left of the face.
  ctx.globalAlpha = 0.1;
  ctx.fillStyle = '#ffffff';
  for (let a = (200 * Math.PI) / 180; a < (255 * Math.PI) / 180; a += 0.01) {
    ctx.fillRect(Math.round(cx + Math.cos(a) * 17), Math.round(cy + Math.sin(a) * 17), 2, 1);
  }
  ctx.globalAlpha = 1;

  // Ticks + numerals.
  const max = kind === 'speedo' ? HUD_CFG.maxKph : 8;
  const step = kind === 'speedo' ? 10 : 0.5;
  const majorEvery = kind === 'speedo' ? 40 : 1;
  const redlineFrom = kind === 'tacho' ? 6.5 : Infinity;
  for (let v = 0; v <= max + 1e-9; v += step) {
    const frac = v / max;
    const a = needleAngle(frac);
    const major = Math.abs(v % majorEvery) < 1e-9;
    const inRed = kind === 'tacho' && v >= redlineFrom;
    const color = inRed ? NEEDLE : major ? PANEL_FG : '#77809a';
    ctx.fillStyle = color;
    const len = major ? 4 : 2;
    for (let rr = 20; rr >= 20 - len; rr--) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * rr), Math.round(cy + Math.sin(a) * rr), 1, 1);
    }
    if (major) {
      const label = kind === 'speedo' ? String(v) : String(v);
      const px = Math.round(cx + Math.cos(a) * 12);
      const py = Math.round(cy + Math.sin(a) * 12);
      drawText(ctx, px - 1, py - 2, label, PANEL_FG);
    }
  }

  // Redline arc band for the tacho.
  if (kind === 'tacho') {
    ctx.fillStyle = NEEDLE;
    const a0 = needleAngle(redlineFrom / 8);
    const a1 = needleAngle(1);
    for (let a = a0; a <= a1 + 1e-9; a += 0.01) {
      ctx.fillRect(Math.round(cx + Math.cos(a) * 19), Math.round(cy + Math.sin(a) * 19), 1, 1);
      ctx.fillRect(Math.round(cx + Math.cos(a) * 18), Math.round(cy + Math.sin(a) * 18), 1, 1);
    }
  }

  // (No on-dial unit label: the numerals own the bottom wedge gap, and
  // the digital window already carries "KM/H" / "GEAR n".)

  // Digital window recess.
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#05070c';
  ctx.fillRect(cx - 21, cy + 19, 42, 11);
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#262c3a';
  ctx.fillRect(cx - 21, cy + 19, 42, 1);
  ctx.fillRect(cx - 21, cy + 29, 42, 1);
  ctx.fillRect(cx - 21, cy + 19, 1, 11);
  ctx.fillRect(cx + 20, cy + 19, 1, 11);

  return c;
}
