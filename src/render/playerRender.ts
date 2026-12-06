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
  const y = p.horizonY + scale * (t.camY - worldY) * halfH;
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
}
