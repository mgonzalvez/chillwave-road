/**
 * Player-car projection gate (AGENTS invariant 12): the chase-cam sprite
 * must always project above the canvas bottom. The downhill regression:
 * y = horizonY + scale·(camY − worldY)·halfH grows unbounded on steep
 * descents and the car vanished off-screen while the road looked fine.
 */
import { describe, expect, it } from 'vitest';
import { createProjectionParams } from '../src/math/projection';
import { drawPlayerCar, type PlayerPaint } from '../src/render/playerRender';
import type { PlayerSprites } from '../src/render/vehicles';
import type { Route } from '../src/world/route';
import { createPlayerState } from '../src/sim/carPhysics';

const params = createProjectionParams(384, 216, {
  fieldOfView: 90,
  cameraHeight: 1200,
  roadHalfWidth: 1000,
  horizonFraction: 0.49,
});

const stubCtx = (): CanvasRenderingContext2D =>
  ({
    fillRect: () => undefined,
    drawImage: () => undefined,
    globalAlpha: 1,
    fillStyle: '',
  }) as unknown as CanvasRenderingContext2D;

const sprites = {
  worldW: 1100,
  worldH: 800,
  spriteW: 28,
  spriteH: 20,
  day: { straight: {}, left: {}, right: {} },
  night: { straight: {}, left: {}, right: {} },
  tailLights: [],
} as unknown as PlayerSprites;

/** camZ lives in segment 0; the player (PLAYER_Z=1500, segLen=300) lands in segment 5. */
function makeRoute(playerElev: number): Route {
  const n = 16;
  const elevations = new Array(n).fill(0);
  elevations[5] = playerElev;
  return { segmentLength: 300, segmentCount: n, elevations, curves: new Array(n).fill(0) } as unknown as Route;
}

function paint(playerElev: number, camY: number) {
  const rect = { x: 0, y: 0, w: 0, h: 0 };
  const t: PlayerPaint = {
    route: makeRoute(playerElev),
    params,
    sprites,
    state: createPlayerState(1),
    camZ: 100,
    camY,
    camX: 0,
    darkness: 0,
    rect,
    flame: 0,
    flameT: 0,
  };
  drawPlayerCar(stubCtx(), t);
  return rect;
}

describe('player car projection', () => {
  it('flat ground: the car sits above the canvas bottom, unclamped', () => {
    const r = paint(0, 1200);
    // horizonY(106) + (1200/1500)·108 ≈ 192 surface.
    expect(r.y + r.h).toBe(192);
    expect(r.y).toBeGreaterThan(0);
  });

  it('steep downhill: the car stays on screen instead of vanishing', () => {
    // camY − worldY = 5200 → unclamped surface y ≈ 480, far off-canvas.
    const r = paint(-4000, 1200);
    expect(r.y + r.h).toBeLessThanOrEqual(216);
    expect(r.y + r.h).toBeGreaterThan(150); // still a real car, not degenerate
  });
});