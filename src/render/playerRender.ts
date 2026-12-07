/**
 * Player-car painter (split out of renderer.ts, Phase 12 backlog #1).
 *
 * Chase-cam placement (AGENTS invariant 12): the road centre is panned 80%
 * opposite the player's steer and the car sits at its true lateral offset,
 * so the net sprite motion against the unpanned centre is the remaining
 * 20%. The curve-offset integrator keeps the car on the road centreline
 * through bends, sampled by depth exactly like the road rows.
 */

import { wrapMod } from '../math/interpolation';
import type { ProjectionParams } from '../math/projection';
import type { Route } from '../world/route';
import { PLAYER_Z, type PlayerState } from '../sim/carPhysics';
import { paintHeadlightPool } from './glow';
import type { PlayerSprites } from './vehicles';

export interface PlayerPaint {
  route: Route;
  params: ProjectionParams;
  sprites: PlayerSprites;
  state: PlayerState;
  camZ: number;
  camY: number;
  camX: number;
  /** 0 = day, 1 = night. */
  darkness: number;
  /** Live QA rect (window.__cwrPlayerRect), mutated in place. */
  rect: { x: number; y: number; w: number; h: number };
  /** Nitro flame intensity 0..1 (arcade only; 0 = no flames). */
  flame: number;
  /** Flicker phase (sim seconds; frozen when paused). */
  flameT: number;
}

export function drawPlayerCar(ctx: CanvasRenderingContext2D, t: PlayerPaint): void {
  const st = t.state;
  const p = t.params;
  const halfW = p.width / 2;
  const halfH = p.height / 2;
  const scale = p.cameraDepth / PLAYER_Z;
  const segLen = t.route.segmentLength;
  const nSeg = t.route.segmentCount;
  const pos = t.camZ + PLAYER_Z;
  const seg = wrapMod(Math.floor(pos / segLen), nSeg);
  const tt = (pos - seg * segLen) / segLen;
  const elevA = t.route.elevations[seg];
  const elevB = t.route.elevations[(seg + 1) % nSeg];
  const worldY = elevA + (elevB - elevA) * tt;
  // Downhill clamp (AGENTS invariant 12): on a steep descent the projected
  // surface falls below the canvas and the car vanishes off the bottom edge
  // while the road still looks fine. The surface at that depth is off-screen
  // too, so pinning the car's bottom near the edge still reads as "on the
  // road"; the margin keeps it clear of the nitro gauge (rows ~199–211).
  // Flat/uphill cases (y < clamp) are untouched.
  const y = Math.min(
    p.horizonY + scale * (t.camY - worldY) * halfH,
    p.height - 18,
  );
  // Curve-offset integrator from the camera to the car's depth, sampled by
  // depth (linear in the segment fraction, current curve included) so the
  // sprite sits exactly on the drawn road centreline.
  let xi = 0;
  let dxi = 0;
  const pSteps = Math.floor(PLAYER_Z / segLen);
  for (let i = 0; i < pSteps; i++) {
    dxi += t.route.curves[wrapMod(Math.floor(pos / segLen) - pSteps + i + nSeg, nSeg)];
    xi += dxi;
  }
  dxi += t.route.curves[seg];
  xi += dxi * tt;
  const x =
    p.width / 2 - (xi + t.camX) * scale * halfW +
    st.lateral * p.roadHalfWidth * scale * halfW;
  const screenW = Math.max(1, Math.round(t.sprites.worldW * scale * halfW));
  const screenH = Math.max(1, Math.round(t.sprites.worldH * scale * halfH));
  // Bump impulse: damped lateral nudge of the sprite on side contacts.
  const bumpX =
    st.bump.dir !== 0
      ? Math.sin(st.bump.t * 40) * st.bump.mag * 5 * st.bump.dir
      : 0;
  const sx = Math.round(x - screenW / 2 + bumpX);
  const sy = Math.round(y - screenH);
  t.rect.x = sx;
  t.rect.y = sy;
  t.rect.w = screenW;
  t.rect.h = screenH;

  if (t.darkness > 0.15) {
    paintHeadlightPool(ctx, sx + screenW / 2, sy, screenW, screenH, t.darkness);
  }
  const shadowH = Math.max(1, Math.round(screenH * 0.08));
  ctx.globalAlpha = 0.28;
  ctx.fillStyle = '#000000';
  ctx.fillRect(sx - 1, Math.round(y) - shadowH + 1, screenW + 2, shadowH);
  ctx.globalAlpha = 1;

  const frame =
    st.steerVisual < -0.33
      ? t.sprites.day.left
      : st.steerVisual > 0.33
        ? t.sprites.day.right
        : t.sprites.day.straight;
  ctx.drawImage(frame, sx, sy, screenW, screenH);
  if (t.darkness > 0.02) {
    const nframe =
      st.steerVisual < -0.33
        ? t.sprites.night.left
        : st.steerVisual > 0.33
          ? t.sprites.night.right
          : t.sprites.night.straight;
    ctx.globalAlpha = t.darkness;
    ctx.drawImage(nframe, sx, sy, screenW, screenH);
    ctx.globalAlpha = 1;
  }

  if (st.braking) {
    const u = screenW / t.sprites.spriteW;
    const v = screenH / t.sprites.spriteH;
    ctx.globalAlpha = 0.95;
    ctx.fillStyle = '#ff5a4a';
    for (const [tx, ty, tw, th] of t.sprites.tailLights) {
      ctx.fillRect(sx + tx * u, sy + ty * v, tw * u, th * v);
    }
    ctx.globalAlpha = 1;
  }

  if (t.flame > 0.01) {
    paintNitroFlames(ctx, sx, sy, screenW, screenH, t.flame, t.flameT);
  }
}

/**
 * Rear-view nitro jets: two exhaust flames hanging off the bumper, facing
 * the camera (down-screen). Pixel stacks — white-hot core, amber middle,
 * red tip — with a deterministic two-sine flicker so paused frames are
 * reproducible. Pure fillRects, no allocation.
 */
function paintNitroFlames(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  screenW: number,
  screenH: number,
  flame: number,
  t: number,
): void {
  const baseY = sy + screenH - 1;
  const L = screenH * (0.55 + 0.45 * flame);
  for (let i = 0; i < 2; i++) {
    const cx = Math.round(sx + screenW * (i === 0 ? 0.3 : 0.7));
    const flick =
      0.72 +
      0.18 * Math.sin(t * 47 + i * 2.1) +
      0.1 * Math.sin(t * 89 + i * 5.3);
    const len = Math.max(2, Math.round(L * flick));
    const coreW = Math.max(1, Math.round(screenW * 0.1));
    const midW = coreW + Math.max(1, Math.round(screenW * 0.06));
    // Tip (longest, narrowest, red)
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = '#ff5a2a';
    ctx.fillRect(cx - (coreW >> 1), baseY, coreW, len);
    // Middle (amber, wider, shorter)
    ctx.fillStyle = '#ffb03c';
    ctx.fillRect(cx - (midW >> 1), baseY, midW, Math.max(2, len - Math.ceil(len * 0.35)));
    // Core (white-hot, shortest)
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(cx - (coreW >> 1), baseY, coreW, Math.max(1, Math.ceil(len * 0.4)));
    ctx.globalAlpha = 1;
  }
}
