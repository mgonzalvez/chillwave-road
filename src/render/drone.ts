/**
 * Drone cam: a true overhead view — the orthogonal renderer for the same
 * world (polish batch follow-up). The 3D row rasteriser, skyline and
 * perspective sprites are all skipped; top-down geometry comes from the
 * DESIGNED course loop (resampleLoop, same spline as the 3D bends and the
 * HUD map), scaled so one segment equals ROAD.segmentLength world units.
 *
 * The view centres on the player but stays NORTH-UP: the track reads as a
 * fixed ribbon and cars move along it (a heading-up rotation made every
 * marker read as a slowly turning square). Cars are top-down markers
 * (body/cabin/nose) oriented along the track heading.
 * Pure fill/stroke canvas work, no per-frame allocation beyond the reused
 * path scratch.
 */

import { ROAD, PROJECTION } from '../config';
import { COURSES, resampleLoop, type CourseId } from '../world/courses';
import type { TrafficVehicle } from '../world/traffic';
import { VEHICLE_COLORS } from './vehicles';
import { mixColors, type Palette } from './palette';

export interface DroneView {
  /** World-unit top-down loop positions, count = n+1 (closed). */
  x: Float64Array;
  y: Float64Array;
  /** Per-segment heading (radians), count = n. */
  head: Float64Array;
  n: number;
}

const viewCache = new Map<CourseId, DroneView>();

/** Deterministic per-course top-down loop in world units. Cached. */
export function buildDroneView(id: CourseId): DroneView {
  const hit = viewCache.get(id);
  if (hit) return hit;
  const course = COURSES.find((c) => c.id === id) ?? COURSES[0];
  const n = ROAD.segmentCount;
  const pts = resampleLoop(course.waypoints, n);
  // Uniform scale: mean segment arc length → ROAD.segmentLength world units.
  let total = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    total += Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
  }
  const s = (n * ROAD.segmentLength) / total;
  const x = new Float64Array(n + 1);
  const y = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) {
    x[i] = pts[i * 2] * s;
    y[i] = pts[i * 2 + 1] * s;
  }
  const head = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    head[i] = Math.atan2(y[j] - y[i], x[j] - x[i]);
  }
  const view: DroneView = { x, y, head, n };
  viewCache.set(id, view);
  return view;
}

export interface DronePaint {
  view: DroneView;
  /** Player position along the loop (camZ + PLAYER_Z). */
  playerPos: number;
  fleet: readonly TrafficVehicle[];
  playerColor: string;
  /** Nitro flame 0..1. */
  flame: number;
  /** Player lateral offset (road-half-width fractions); default 0. */
  lateral?: number;
  palette: Palette;
  width: number;
  height: number;
}

/** px per world unit: road (2000u) reads ~80px, ~5.4k units visible vertically. */
const K = 0.04;

function lerpPos(z: number, lateral: number, view: DroneView): [number, number, number] {
  const segLen = ROAD.segmentLength;
  const n = view.n;
  const f = ((z % (n * segLen)) + n * segLen) % (n * segLen) / segLen;
  const i = Math.floor(f) % n;
  const t = f - Math.floor(f);
  const px = view.x[i] + (view.x[i + 1] - view.x[i]) * t;
  const py = view.y[i] + (view.y[i + 1] - view.y[i]) * t;
  const h = view.head[i];
  // Right-hand perpendicular (y-down space) for the lane offset.
  const rx = -Math.sin(h);
  const ry = Math.cos(h);
  return [px + rx * lateral, py + ry * lateral, h];
}

/**
 * Overhead frame: ground wash → shoulder ribbon → road ribbon → centre line
 * → finish band → traffic → player. Rotated so the player's heading is up.
 */
export function paintDrone(ctx: CanvasRenderingContext2D, p: DronePaint): void {
  const { width, height } = p;
  const segLen = ROAD.segmentLength;
  const n = p.view.n;
  const [px, py] = lerpPos(p.playerPos, 0, p.view);
  const [qx, qy, qh] = lerpPos(
    p.playerPos,
    (p.lateral ?? 0) * PROJECTION.roadHalfWidth,
    p.view,
  );

  ctx.fillStyle = p.palette.groundA;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(Math.round(width / 2), Math.round(height * 0.62));
  // North-up: the track stays fixed on screen and cars move along it (a
  // heading-up world rotation made every marker read as a slowly turning
  // square). Only translation follows the player.
  ctx.scale(K, K);
  ctx.translate(-px, -py);
  // From here on: world units, player at origin facing up.

  const i0 = Math.floor(p.playerPos / segLen) % n;
  const roadW = PROJECTION.roadHalfWidth * 2;

  const ribbon = (w: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = -14; k <= 26; k++) {
      const i = ((i0 + k) % n + n) % n;
      const X = p.view.x[i];
      const Y = p.view.y[i];
      if (k === -14) ctx.moveTo(X, Y);
      else ctx.lineTo(X, Y);
    }
    ctx.stroke();
  };

  ribbon(roadW + 260, p.palette.shoulder);
  ribbon(roadW, p.palette.road);

  // Centre line (dashed).
  ctx.strokeStyle = p.palette.centerLine;
  ctx.lineWidth = 26;
  ctx.setLineDash([300, 300]);
  ctx.beginPath();
  for (let k = -14; k <= 26; k++) {
    const i = ((i0 + k) % n + n) % n;
    const X = p.view.x[i];
    const Y = p.view.y[i];
    if (k === -14) ctx.moveTo(X, Y);
    else ctx.lineTo(X, Y);
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Finish band across the ribbon at segment 0.
  {
    const h = p.view.head[0];
    const rx = -Math.sin(h);
    const ry = Math.cos(h);
    const hw = roadW / 2;
    ctx.lineWidth = 120;
    ctx.setLineDash([150, 150]);
    ctx.strokeStyle = '#e8e8e0';
    ctx.beginPath();
    ctx.moveTo(p.view.x[0] - rx * hw, p.view.y[0] - ry * hw);
    ctx.lineTo(p.view.x[0] + rx * hw, p.view.y[0] + ry * hw);
    ctx.stroke();
    ctx.strokeStyle = '#14141a';
    ctx.lineDashOffset = 150;
    ctx.beginPath();
    ctx.moveTo(p.view.x[0] - rx * hw, p.view.y[0] - ry * hw);
    ctx.lineTo(p.view.x[0] + rx * hw, p.view.y[0] + ry * hw);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineDashOffset = 0;
  }

  // Traffic + rivals as top-down car markers oriented along the track.
  for (const v of p.fleet) {
    const [vx, vy, vh] = lerpPos(v.pos, v.laneOff * PROJECTION.roadHalfWidth, p.view);
    const color = VEHICLE_COLORS[v.color] ?? '#888888';
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(vh + Math.PI / 2);
    carMarker(ctx, color);
    ctx.restore();
  }

  // Player: same marker in the chosen colour, nose along the heading,
  // nitro flames hanging off the rear. Shows the TRUE lane so the view
  // stays honest about lane-keeping.
  ctx.save();
  ctx.translate(qx, qy);
  ctx.rotate(qh + Math.PI / 2);
  if (p.flame > 0.01) {
    ctx.fillStyle = '#ff8a3c';
    ctx.fillRect(-110, 230, 220, Math.round(260 * p.flame));
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(-70, 230, 140, Math.round(120 * p.flame));
  }
  playerMarker(ctx, p.playerColor);
  ctx.restore();

  ctx.restore();
}

/**
 * Player marker: duotone so the hero reads at a glance against traffic —
 * dark outline, body colour, white racing stripe and spoiler bar over dark
 * glass. Traffic markers (carMarker) carry no outline or stripe.
 */
function playerMarker(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.fillStyle = '#101318'; // outline
  ctx.fillRect(-150, -240, 300, 480);
  ctx.fillStyle = color; // body
  ctx.fillRect(-140, -230, 280, 460);
  ctx.fillStyle = '#f2f2ec'; // racing stripe (under the glass)
  ctx.fillRect(-22, -230, 44, 460);
  ctx.fillStyle = '#232e46'; // glass, dark like traffic but framed by stripe
  ctx.fillRect(-100, -160, 200, 140);
  ctx.fillRect(-90, 70, 180, 60);
  ctx.fillStyle = '#f2f2ec'; // spoiler bar, partial width
  ctx.fillRect(-110, 180, 220, 40);
}

/**
 * Top-down car marker in local units, nose at −y: body, cabin glass band and
 * a nose shade — enough anatomy to read as a car at ~10×16 px instead of a
 * bare square.
 */
function carMarker(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.fillStyle = color;
  ctx.fillRect(-140, -230, 280, 460); // body
  ctx.fillStyle = '#232e46'; // windshield + greenhouse, ahead of centre
  ctx.fillRect(-100, -160, 200, 150);
  ctx.fillStyle = mixColors(color, '#ffffff', 0.18); // roof band
  ctx.fillRect(-100, -10, 200, 70);
  ctx.fillStyle = '#232e46'; // rear glass
  ctx.fillRect(-90, 60, 180, 60);
  ctx.fillStyle = mixColors(color, '#000000', 0.35);
  ctx.fillRect(-140, -230, 280, 70); // nose shade
  ctx.fillStyle = mixColors(color, '#ffffff', 0.22);
  ctx.fillRect(-140, 160, 280, 70); // tail highlight
}