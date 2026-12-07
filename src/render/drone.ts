/**
 * Drone cam: a true overhead view — the orthogonal renderer for the same
 * world (polish batch follow-up). The 3D row rasteriser, skyline and
 * perspective sprites are all skipped; top-down geometry comes from the
 * DESIGNED course loop (resampleLoop, same spline as the 3D bends and the
 * HUD map), scaled so one segment equals ROAD.segmentLength world units.
 *
 * The view centres on the player and rotates so their heading points up:
 * the road ribbon scrolls past and traffic/rivals are dots-on-road markers.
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
  palette: Palette;
  width: number;
  height: number;
}

/** px per world unit: road (2000u) reads ~64px, ~7k units visible vertically. */
const K = 0.032;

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
  const [px, py, ph] = lerpPos(p.playerPos, 0, p.view);

  ctx.fillStyle = p.palette.groundA;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  ctx.translate(Math.round(width / 2), Math.round(height * 0.62));
  ctx.rotate(-ph - Math.PI / 2);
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

  // Traffic + rivals as rotated markers.
  for (const v of p.fleet) {
    const [vx, vy, vh] = lerpPos(v.pos, v.laneOff * PROJECTION.roadHalfWidth, p.view);
    const color = VEHICLE_COLORS[v.color] ?? '#888888';
    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(vh);
    ctx.fillStyle = mixColors(color, '#0a0e18', 0.15);
    ctx.fillRect(-140, -230, 280, 460);
    ctx.restore();
  }

  // Player at their world position (the user-space origin is world 0,0;
  // translate(-px,-py) only re-centres the view, so the marker must be
  // drawn at px,py like the traffic markers are).
  ctx.save();
  ctx.translate(px, py);
  if (p.flame > 0.01) {
    ctx.fillStyle = '#ff8a3c';
    ctx.fillRect(-110, 230, 220, Math.round(260 * p.flame));
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(-70, 230, 140, Math.round(120 * p.flame));
  }
  ctx.fillStyle = p.playerColor;
  ctx.fillRect(-140, -230, 280, 460);
  ctx.fillStyle = mixColors(p.playerColor, '#000000', 0.35);
  ctx.fillRect(-140, -230, 280, 90); // nose shade
  ctx.restore();

  ctx.restore();
}