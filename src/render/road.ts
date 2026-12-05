/**
 * Road renderer: distance-indexed segment strips rasterised row-by-row with
 * fillRect — no canvas paths, so every pixel edge stays hard and crisp
 * (spec §3: nearest-neighbor pixel look; §6.2: no cracks or spikes).
 *
 * For each visible segment we know its projected near/far screen rows and
 * perspective scales. Every screen row inside that range is one horizontal
 * scanline whose road half-width and marking offsets are linearly
 * interpolated between the segment's far and near projections. Markings
 * (dashes, rumble stripes, ground shading) come from WORLD distance, never
 * frame counts, so they stay attached to the road at any speed and remain
 * continuous across the loop seam (spec §6.2).
 */

import type { ProjectionParams } from '../math/projection';
import { isDashOn, groundShadePhase, type Route } from '../world/route';
import type { Palette } from './palette';

export interface RoadDrawState {
  /** Camera position within the route loop, [0, route.length). */
  camZ: number;
  route: Route;
  params: ProjectionParams;
  /** Screen x of the road center (vanishing point x), logical px. */
  centerX: number;
  palette: Palette;
  drawDistance: number;
  nearClip: number;
}

/** Lateral offsets as fractions of road half-width (R). */
const RUMBLE_INNER = 0.9;
const EDGE_LINE_INNER = 0.84;
const EDGE_LINE_OUTER = 0.88;
const LANE_LINE_HALF = 0.012;
const CENTER_LINE_HALF = 0.014;
const CENTER_LINE_GAP = 0.05;
const SHOULDER_OUTER = 1.18;

export function drawRoad(ctx: CanvasRenderingContext2D, s: RoadDrawState): void {
  const { route, params: p, palette, centerX } = s;
  const segLen = route.segmentLength;
  const R = p.roadHalfWidth;
  const halfW = p.width / 2;
  const baseIndex = Math.floor(s.camZ / segLen);

  // Iterate far → near so nearer segments overwrite farther ones.
  for (let k = s.drawDistance - 1; k >= 0; k--) {
    const zNearRaw = (baseIndex + k) * segLen - s.camZ;
    const zFar = zNearRaw + segLen;
    if (zFar <= s.nearClip) continue;
    const zNear = Math.max(zNearRaw, s.nearClip);

    const scaleN = p.cameraDepth / zNear;
    const scaleF = p.cameraDepth / zFar;
    const yN = p.horizonY + scaleN * p.cameraHeight * (p.height / 2);
    const yF = p.horizonY + scaleF * p.cameraHeight * (p.height / 2);

    // Half-open row range [round(yF), round(yN)) so adjacent segments tile
    // exactly with no gap rows and no overlap (nearer segments are drawn
    // later and would win anyway).
    const rowStart = Math.round(yF);
    const rowEnd = Math.min(Math.round(yN), p.height);
    if (rowEnd <= rowStart) continue;

    const worldZ = s.camZ + zNearRaw;
    const dashOn = isDashOn(worldZ, route);
    const groundColor = groundShadePhase(worldZ, route) === 0 ? palette.groundA : palette.groundB;
    const rumbleColor = dashOn ? palette.rumbleA : palette.rumbleB;

    const rowSpan = yN - yF;

    for (let row = rowStart; row < rowEnd; row++) {
      // Interpolation parameter at the row's centre for stable sampling.
      const t = rowSpan > 0 ? (row + 0.5 - yF) / rowSpan : 1;
      const scale = scaleF + (scaleN - scaleF) * t;

      // Ground band, full width.
      ctx.fillStyle = groundColor;
      ctx.fillRect(0, row, p.width, 1);

      const hwRoad = scale * R * halfW;
      const hwShoulder = hwRoad * SHOULDER_OUTER;

      // Shoulder.
      ctx.fillStyle = palette.shoulder;
      ctx.fillRect(
        Math.round(centerX - hwShoulder),
        row,
        Math.max(1, Math.round(centerX + hwShoulder) - Math.round(centerX - hwShoulder)),
        1,
      );

      // Road surface.
      const roadL = Math.round(centerX - hwRoad);
      const roadR = Math.round(centerX + hwRoad);
      ctx.fillStyle = palette.road;
      ctx.fillRect(roadL, row, Math.max(1, roadR - roadL), 1);

      // Rumble strips on the road edge, alternating with the dash rhythm.
      if (dashOn && roadR - roadL >= 4) {
        ctx.fillStyle = rumbleColor;
        const rumbleW = Math.max(1, Math.round(hwRoad * (1 - RUMBLE_INNER)));
        ctx.fillRect(roadR - rumbleW, row, rumbleW, 1);
        ctx.fillRect(roadL, row, rumbleW, 1);
      }

      // Solid white edge lines.
      if (roadR - roadL >= 6) {
        ctx.fillStyle = palette.laneLine;
        const eIn = Math.round(hwRoad * EDGE_LINE_INNER);
        const eOut = Math.round(hwRoad * EDGE_LINE_OUTER);
        const w = Math.max(1, eOut - eIn);
        ctx.fillRect(centerX - eOut, row, w, 1);
        ctx.fillRect(centerX + eIn, row, w, 1);
      }

      // Dashed white lane dividers at ±R/2 (4 lanes → dividers at half-width).
      if (dashOn && roadR - roadL >= 10) {
        ctx.fillStyle = palette.laneLine;
        const lw = Math.max(1, Math.round(hwRoad * LANE_LINE_HALF));
        for (const laneX of [centerX - Math.round(hwRoad * 0.5), centerX + Math.round(hwRoad * 0.5)]) {
          ctx.fillRect(laneX - Math.floor(lw / 2), row, lw, 1);
        }
      }

      // Double yellow center line.
      if (roadR - roadL >= 4) {
        ctx.fillStyle = palette.centerLine;
        const cIn = Math.round(hwRoad * CENTER_LINE_GAP);
        const cOut = Math.round(hwRoad * (CENTER_LINE_GAP + CENTER_LINE_HALF));
        const w = Math.max(1, cOut - cIn);
        ctx.fillRect(centerX - cOut, row, w, 1);
        ctx.fillRect(centerX + cIn, row, w, 1);
      }
    }
  }
}