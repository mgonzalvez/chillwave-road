/**
 * Traffic painter (split out of renderer.ts, Phase 12 backlog #1).
 *
 * Owns bucketing of the fleet into per-segment buckets and the far→near
 * paint of each bucket: direct depth projection (never frame-derived, which
 * made positions flap), LOD clamp, shadows, day/night crossfade, taillight
 * glow, headlight pools, depth-fog overlay and rival name tags.
 *
 * Everything arrives through the TrafficPaint context so the module stays
 * pure w.r.t. renderer state and the hot loop allocates nothing.
 */

import { wrapMod } from '../math/interpolation';
import type { ProjectionParams } from '../math/projection';
import type { Route } from '../world/route';
import type { TrafficVehicle } from '../world/traffic';
import { drawText, textWidth } from '../world/font';
import { fogAlphaFor, type FogLadder } from './fog';
import { paintHeadlightPool } from './glow';
import type { VehicleSprite } from './vehicles';

/** Screen rect of a drawn vehicle (QA hook + pooled diagnostics). */
export interface VehicleRect {
  sx: number;
  sy: number;
  w: number;
  h: number;
  name?: string;
  key: string;
  z: number;
  k: number;
  t: number;
  speed: number;
}

export interface TrafficPaint {
  route: Route;
  params: ProjectionParams;
  /** 0 = day, 1 = night. */
  darkness: number;
  /** Chase-cam world lateral pan (same sign convention as road rows). */
  camX: number;
  camZ: number;
  camY: number;
  fog: FogLadder | null;
  vehicleSprites: VehicleSprite[][];
}

/**
 * Assign visible vehicles to their segment buckets (reused arrays).
 * Returns the visible count.
 */
export function bucketFleet(
  fleet: readonly TrafficVehicle[],
  buckets: TrafficVehicle[][],
  camZ: number,
  frac: number,
  n: number,
  segLen: number,
  routeLength: number,
): number {
  for (let i = 0; i < n; i++) {
    if (!buckets[i]) buckets[i] = [];
    buckets[i].length = 0;
  }
  const limit = n * segLen;
  let visible = 0;
  for (const v of fleet) {
    const rel = wrapMod(v.pos - camZ, routeLength);
    if (rel >= limit) continue;
    const k = Math.floor((rel + frac) / segLen);
    if (k >= 0 && k < n) {
      buckets[k].push(v);
      visible++;
    }
  }
  return visible;
}

/** Draw one bucket far→near inside the segment pass.
 *
 *  Vehicle screen geometry is projected DIRECTLY from its depth (rel),
 *  not from a segment frame: deriving scale/offsets from frames[k] made
 *  positions flap ±2-3 px whenever the bucket index alternated between
 *  adjacent frames (the "jittery ghost" bug). The bucket index only
 *  orders occlusion here, never geometry. */
export function paintTrafficBucket(
  ctx: CanvasRenderingContext2D,
  t: TrafficPaint,
  bucket: TrafficVehicle[],
  k: number,
): void {
  if (!bucket || bucket.length === 0) return;
  const { route, params: p } = t;
  const halfW = p.width / 2;
  const halfH = p.height / 2;
  const segLen = route.segmentLength;
  const baseIndex = Math.floor(t.camZ / segLen);
  const nSeg = route.segmentCount;

  // Farthest first within the bucket.
  bucket.sort((a, b) => b.pos - a.pos);

  for (const v of bucket) {
    const sprite = t.vehicleSprites[v.cls][v.color];
    const rel = wrapMod(v.pos - t.camZ, route.length);
    if (rel <= 0) continue;

    // Direct projection from depth: continuous by construction.
    const scale = p.cameraDepth / rel;
    const steps = Math.floor(rel / segLen);
    const t2 = (rel - steps * segLen) / segLen;
    const seg = (baseIndex + steps) % nSeg;
    const elevA = route.elevations[seg];
    const elevB = route.elevations[(seg + 1) % nSeg];
    const worldY = elevA + (elevB - elevA) * t2;
    const y = p.horizonY + scale * (t.camY - worldY) * halfH;

    // Lateral curve offset: re-run the road integrator from the camera to
    // the vehicle's depth (≤ draw-distance segments; cheap at ≤8 vehicles).
    let x = 0;
    let dx = 0;
    for (let i = 0; i < steps; i++) {
      dx += route.curves[(baseIndex + i) % nSeg];
      x += dx;
    }
    // Match the road rows exactly: linear in t2 with the current
    // segment's curve already in dx (see computeFrames integrator order).
    dx += route.curves[seg];
    x += dx * t2;

    // Same chase-cam convention as the road rows: pan opposite the
    // player's steer, lane offsets at full screen scale. Without the camX
    // term nearby traffic sat up to ~130px off the road (shoulder/grass)
    // and contact no longer lined up with the player sprite.
    const cx =
      p.width / 2 - (x + t.camX) * scale * halfW +
      v.laneOff * p.roadHalfWidth * scale * halfW;

    // LOD clamp: distant cars keep a readable minimum size instead of
    // vanishing into sub-pixel specks long before the draw distance.
    // Width scales with halfW (the road's horizontal scale) so cars stay
    // lane-proportionate at every depth.
    const s = Math.max(scale, 2 / (sprite.worldH * halfH));
    const drawH = sprite.worldH * s * halfH;
    const screenW = Math.max(1, Math.round(sprite.worldW * s * halfW));
    const h = Math.max(1, Math.round(drawH));
    const sx = Math.round(cx - screenW / 2);
    const sy = Math.round(y - h);

    // Headlight pool at night (ahead of the car, on the road).
    if (t.darkness > 0.15) {
      paintHeadlightPool(ctx, sx + screenW / 2, sy, screenW, h, t.darkness);
    }

    // Ground shadow first, so the vehicle sits on the road.
    const shadowH = Math.max(1, Math.round(drawH * 0.08));
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#000000';
    ctx.fillRect(sx - 1, Math.round(y) - shadowH + 1, screenW + 2, shadowH);
    ctx.globalAlpha = 1;

    const dayAlpha = 1 - t.darkness;
    if (dayAlpha > 0.02) ctx.drawImage(sprite.day, sx, sy, screenW, h);
    emitRect({
      sx,
      sy,
      w: screenW,
      h,
      name: v.name,
      key: `${v.cls}:${v.color}:${v.lane}`,
      z: rel,
      k,
      t: t2,
      speed: v.speed,
    });
    if (t.darkness > 0.02) {
      ctx.globalAlpha = t.darkness;
      ctx.drawImage(sprite.night, sx, sy, screenW, h);
      ctx.globalAlpha = 1;
      // Taillight glow: two small red cores at the rear corners.
      const glow = Math.max(1, Math.round(drawH * 0.12));
      ctx.globalAlpha = t.darkness * 0.5;
      ctx.fillStyle = '#ff5a4a';
      ctx.fillRect(sx, sy + h - glow, glow, glow);
      ctx.fillRect(sx + screenW - glow, sy + h - glow, glow, glow);
      ctx.globalAlpha = 1;
    }
    // Depth fog on the vehicle body.
    if (t.fog) {
      const fa = fogAlphaFor(scale);
      if (fa > 0.05) {
        ctx.globalAlpha = fa;
        ctx.fillStyle = t.fog.color;
        ctx.fillRect(sx, sy, screenW, h);
        ctx.globalAlpha = 1;
      }
    }
    // Rival name tags: only once the car is big enough to read.
    if (v.name !== undefined && screenW >= 10) {
      const tag = v.name;
      ctx.globalAlpha = 0.85;
      drawText(
        ctx,
        Math.round(sx + screenW / 2 - textWidth(tag) / 2),
        sy - 7,
        tag,
        '#f2ead8',
      );
      ctx.globalAlpha = 1;
    }
  }
}

/**
 * Rect pool (backlog #2): vehicle screen rects are written into a module
 * pool that grows to the fleet size once and then mutates in place — zero
 * per-frame allocation in steady state. `trimRects` copies references into
 * the caller's live QA array (stable identity for window.__cwrVehicles).
 */
const pool: VehicleRect[] = [];
let write = 0;
const EMPTY: VehicleRect = {
  sx: 0, sy: 0, w: 0, h: 0, key: '', z: 0, k: 0, t: 0, speed: 0,
};

/** Call once per frame before painting. */
export function resetRects(): void {
  write = 0;
}

export function emitRect(r: VehicleRect): void {
  if (write >= pool.length) pool.push({ ...EMPTY });
  Object.assign(pool[write++], r);
}

/** Copy the frame's rects into the exposed live array (no allocation). */
export function trimRects(view: VehicleRect[]): void {
  view.length = write;
  for (let i = 0; i < write; i++) view[i] = pool[i];
}
