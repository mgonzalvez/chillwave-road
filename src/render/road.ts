/**
 * Road renderer: distance-indexed segment strips rasterised row-by-row with
 * fillRect — no canvas paths, so every pixel edge stays hard and crisp
 * (spec §3; §6.2: no cracks or spikes).
 *
 * Two passes per frame:
 *  1. computeFrames — near→far projection of every visible segment, with
 *     curve offset accumulation (the classic dx/curve integrator) and hill
 *     elevation. Frames are written into a reusable scratch array, so a
 *     steady frame performs zero allocations (spec §11).
 *  2. paintSegmentRows — far→near row rasterisation per segment, so nearer
 *     geometry (including hills) occludes farther geometry correctly.
 *
 * Markings derive from WORLD distance, never frame counts, and stay
 * continuous across the loop seam (spec §6.2).
 */

import type { ProjectionParams } from '../math/projection';
import { clamp } from '../math/interpolation';
import {
  groundShadePhase,
  isDashOn,
  type Route,
} from '../world/route';
import type { RoadsideFeature } from '../world/features';
import type { Palette } from './palette';
import { fogLevelFor, type FogLadder } from './fog';

export interface SegmentFrame {
  segIdx: number;
  /** Absolute world Z of the segment's near edge (pattern source). */
  worldZ: number;
  /** Near/far perspective scales. */
  scaleN: number;
  scaleF: number;
  /** Near/far screen rows of the road surface. */
  yN: number;
  yF: number;
  /** Near/far lateral curve offset in world units (dx integrator). */
  xOffN: number;
  xOffF: number;
  dashOn: boolean;
  shade: 0 | 1;
  /** True on the seam segment when the arcade finish band is enabled. */
  finishOn: boolean;
  features: RoadsideFeature[];
}

export interface FrameComputeState {
  /** Camera position within the route loop, [0, route.length). */
  camZ: number;
  /** Camera world Y (road elevation under the camera + camera height). */
  camY: number;
  route: Route;
  params: ProjectionParams;
  drawDistance: number;
  nearClip: number;
  features: RoadsideFeature[][];
  /** Depth-fog ladder (weather); null/absent keeps v2 colours exact. */
  fog?: FogLadder | null;
  /**
   * Arcade-only flag: when true, the seam segment (segIdx 0) carries the
   * checkered start/finish band. Left false in screensaver mode so its
   * frames — and pixels — stay byte-identical to v2 (AGENTS invariant 6).
   */
  finishLine?: boolean;
}

/**
 * Project every visible segment near→far into `out` (grown as needed).
 * Returns the frame count. Curve offsets accumulate with the classic
 * integrator: p1 sees x, p2 sees x+dx, then dx += curve, x += dx.
 */
export function computeFrames(s: FrameComputeState, out: SegmentFrame[]): number {
  const { route, params: p } = s;
  const segLen = route.segmentLength;
  const baseIndex = Math.floor(s.camZ / segLen);
  const halfH = p.height / 2;

  let x = 0;
  let dx = 0;
  let n = 0;

  for (let k = 0; k < s.drawDistance; k++) {
    const segIdx = (baseIndex + k) % route.segmentCount;
    const zNearRaw = (baseIndex + k) * segLen - s.camZ;
    const zFar = zNearRaw + segLen;
    if (zFar <= s.nearClip) continue;
    const zNear = Math.max(zNearRaw, s.nearClip);

    const scaleN = p.cameraDepth / zNear;
    const scaleF = p.cameraDepth / zFar;
    // Elevation is stored at segment boundaries: segment k spans
    // elev[k] (near edge) → elev[k+1] (far edge), so the far edge of one
    // segment and the near edge of the next project to the same screen row
    // and the scanline bands tile without gap rows on hills.
    const worldYN = route.elevations[segIdx];
    const worldYF = route.elevations[(segIdx + 1) % route.segmentCount];
    const yN = p.horizonY + scaleN * (s.camY - worldYN) * halfH;
    const yF = p.horizonY + scaleF * (s.camY - worldYF) * halfH;

    const worldZ = s.camZ + zNearRaw;

    if (out.length <= n) {
      out.push({
        segIdx: 0, worldZ: 0, scaleN: 0, scaleF: 0, yN: 0, yF: 0,
        xOffN: 0, xOffF: 0, dashOn: false, shade: 0, finishOn: false, features: [],
      });
    }
    const f = out[n];
    f.segIdx = segIdx;
    f.worldZ = worldZ;
    f.scaleN = scaleN;
    f.scaleF = scaleF;
    f.yN = yN;
    f.yF = yF;
    f.xOffN = x;
    f.xOffF = x + dx;
    f.dashOn = isDashOn(worldZ, route);
    f.shade = (groundShadePhase(worldZ, route) === 0 ? 0 : 1) as 0 | 1;
    // The band spans exactly one segment (the seam): segIdx 0 only.
    f.finishOn = s.finishLine === true && segIdx === 0;
    f.features = s.features[segIdx];
    n++;

    // Curve integrator (p1 at x, p2 at x+dx, then advance).
    dx += route.curves[segIdx];
    x += dx;
  }
  return n;
}

/** Lateral offsets as fractions of road half-width (R). */
const RUMBLE_INNER = 0.9;
const EDGE_LINE_INNER = 0.84;
const EDGE_LINE_OUTER = 0.88;
const LANE_LINE_HALF = 0.012;
const CENTER_LINE_HALF = 0.014;
const CENTER_LINE_GAP = 0.05;
const SHOULDER_OUTER = 1.18;

export interface RowRange {
  top: number;
  rowEnd: number;
}

/**
 * Row rasterisation range for one segment, given the previous (farther)
 * segment's rowEnd. Pure so the tiling invariants are unit-testable:
 *  - only the farthest segment extends up to the horizon (top = min(...)),
 *  - nearer segments never start above their own projection, so they can
 *    never repaint rows that belong to farther geometry (sprite wipe bug).
 */
export function segmentRowRange(
  f: SegmentFrame,
  params: ProjectionParams,
  prevEnd: number,
): RowRange | null {
  const rowStart = Math.round(f.yF);
  const rowEnd = Math.min(Math.round(f.yN), params.height);
  if (rowEnd <= rowStart) return null;
  return { top: Math.min(rowStart, prevEnd), rowEnd };
}

/** Paint one segment's scanlines. Call far→near for correct occlusion.
 *  `prevEnd` is the previous (farther) segment's rowEnd; returns this
 *  segment's rowEnd so the renderer can chain the ranges. */
export function paintSegmentRows(
  ctx: CanvasRenderingContext2D,
  s: { route: Route; params: ProjectionParams; palette: Palette; camX?: number; fog?: FogLadder | null },
  f: SegmentFrame,
  prevEnd: number,
): number {
  const { params: p, palette } = s;
  const R = p.roadHalfWidth;
  const halfW = p.width / 2;

  const range = segmentRowRange(f, p, prevEnd);
  if (!range) return prevEnd;
  const { top, rowEnd } = range;

  const baseGround = f.shade === 0 ? palette.groundA : palette.groundB;
  const baseRumble = f.dashOn ? palette.rumbleA : palette.rumbleB;
  const fogLevels = s.fog?.levels;

  const rowSpan = f.yN - f.yF;
  const xSpan = f.xOffF - f.xOffN;
  // Chase-cam lateral world offset (arcade mode); 0 keeps screensaver
  // rendering bit-identical.
  const camX = s.camX ?? 0;

  for (let row = top; row < rowEnd; row++) {
    // Interpolation parameter at the row's centre for stable sampling;
    // clamped so the horizon-extension row samples the far edge.
    const t = rowSpan > 0 ? clamp((row + 0.5 - f.yF) / rowSpan, 0, 1) : 1;
    const scale = f.scaleF + (f.scaleN - f.scaleF) * t;
    const xOff = f.xOffN + xSpan * t;
    const cx = Math.round(p.width / 2 - (xOff - camX) * scale * halfW);

    // Depth fog: blend every band toward the fog colour by projected depth
    // (table lookup per row — no per-row string mixing, no allocation).
    let groundColor = baseGround;
    let rumbleColor = baseRumble;
    let roadColor = palette.road;
    let shoulderColor = palette.shoulder;
    let laneColor = palette.laneLine;
    let centerColor = palette.centerLine;
    if (fogLevels) {
      const lv = fogLevels[fogLevelFor(scale, fogLevels.length)];
      groundColor = f.shade === 0 ? lv.groundA : lv.groundB;
      rumbleColor = f.dashOn ? lv.rumbleA : lv.rumbleB;
      roadColor = lv.road;
      shoulderColor = lv.shoulder;
      laneColor = lv.laneLine;
      centerColor = lv.centerLine;
    }

    // Ground band, full width.
    ctx.fillStyle = groundColor;
    ctx.fillRect(0, row, p.width, 1);

    const hwRoad = scale * R * halfW;
    const hwShoulder = hwRoad * SHOULDER_OUTER;

    // Shoulder.
    const shL = Math.round(cx - hwShoulder);
    const shR = Math.round(cx + hwShoulder);
    ctx.fillStyle = shoulderColor;
    ctx.fillRect(shL, row, Math.max(1, shR - shL), 1);

    // Road surface.
    const roadL = Math.round(cx - hwRoad);
    const roadR = Math.round(cx + hwRoad);
    const roadW = Math.max(1, roadR - roadL);
    ctx.fillStyle = roadColor;
    ctx.fillRect(roadL, row, roadW, 1);

    // Rumble strips on the road edge, alternating with the dash rhythm.
    if (f.dashOn && roadW >= 4) {
      ctx.fillStyle = rumbleColor;
      const rumbleW = Math.max(1, Math.round(hwRoad * (1 - RUMBLE_INNER)));
      ctx.fillRect(roadR - rumbleW, row, rumbleW, 1);
      ctx.fillRect(roadL, row, rumbleW, 1);
    }

    // Solid white edge lines.
    if (roadW >= 6) {
      ctx.fillStyle = laneColor;
      const eIn = Math.round(hwRoad * EDGE_LINE_INNER);
      const eOut = Math.round(hwRoad * EDGE_LINE_OUTER);
      const w = Math.max(1, eOut - eIn);
      ctx.fillRect(cx - eOut, row, w, 1);
      ctx.fillRect(cx + eIn, row, w, 1);
    }

    // Dashed white lane dividers at ±R/2 (4 lanes → dividers at half-width).
    if (f.dashOn && roadW >= 10) {
      ctx.fillStyle = laneColor;
      const lw = Math.max(1, Math.round(hwRoad * LANE_LINE_HALF));
      for (const laneX of [cx - Math.round(hwRoad * 0.5), cx + Math.round(hwRoad * 0.5)]) {
        ctx.fillRect(laneX - Math.floor(lw / 2), row, lw, 1);
      }
    }

    // Double yellow center line.
    if (roadW >= 4) {
      ctx.fillStyle = centerColor;
      const cIn = Math.round(hwRoad * CENTER_LINE_GAP);
      const cOut = Math.round(hwRoad * (CENTER_LINE_GAP + CENTER_LINE_HALF));
      const w = Math.max(1, cOut - cIn);
      ctx.fillRect(cx - cOut, row, w, 1);
      ctx.fillRect(cx + cIn, row, w, 1);
    }

    // Checkered start/finish band (arcade only, seam segment). Painted over
    // every marking so it reads as road furniture. Cell rows are anchored to
    // WORLD distance within the band (no shimmer as the band sweeps past);
    // columns are fixed across the road width.
    if (f.finishOn && roadW >= 4) {
      const bandRows = 4; // checker rows across the band's one-segment depth
      const rowCell = Math.floor((1 - t) * bandRows) & 1;
      for (let c = 0; c < 8; c++) {
        const x0 = roadL + Math.round((c * roadW) / 8);
        const x1 = roadL + Math.round(((c + 1) * roadW) / 8);
        if (x1 <= x0) continue;
        ctx.fillStyle = (c + rowCell) & 1 ? '#15161c' : '#e8e6da';
        ctx.fillRect(x0, row, x1 - x0, 1);
      }
    }
  }

  return rowEnd;
}