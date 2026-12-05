/**
 * Pseudo-3D road projection (OutRun / Top Gear style). Pure functions only —
 * no canvas access — so the perspective math is unit-testable.
 *
 * Model: the camera sits at world (cameraX, cameraHeight, 0) looking down +z
 * at a flat road at y = 0. A point at depth z (> 0, in front of the camera)
 * and lateral offset x projects to:
 *
 *   scale     = cameraDepth / z
 *   screenY   = horizonY + scale * cameraHeight * (height / 2)
 *   screenX   = centerX + scale * x * (width / 2)
 *
 * As z → ∞ the point converges to the vanishing point (centerX, horizonY);
 * both the vertical drop below the horizon and the projected width fall off
 * as 1/z (tested for monotonicity).
 */

export interface ProjectionParams {
  width: number;
  height: number;
  /** Vanishing point y in logical pixels. */
  horizonY: number;
  /** 1 / tan(fov / 2). */
  cameraDepth: number;
  /** Camera height above the road plane, world units. */
  cameraHeight: number;
  /** Road half-width, world units (used for projected road width). */
  roadHalfWidth: number;
}

export interface Projected {
  /** Perspective scale factor (cameraDepth / z). */
  scale: number;
  /** Screen y of the road surface at this depth, logical px. */
  y: number;
  /** Projected road half-width at this depth, logical px. */
  halfWidth: number;
}

/** cameraDepth = 1 / tan(fov/2), fov in degrees. */
export function cameraDepthFromFov(fovDegrees: number): number {
  return 1 / Math.tan((fovDegrees * Math.PI) / 360);
}

/** Project a depth (world units in front of the camera) onto the screen. */
export function projectDepth(z: number, p: ProjectionParams): Projected {
  if (z <= 0) {
    throw new RangeError(`projectDepth requires z > 0, got ${z}`);
  }
  const scale = p.cameraDepth / z;
  return {
    scale,
    y: p.horizonY + scale * p.cameraHeight * (p.height / 2),
    halfWidth: scale * p.roadHalfWidth * (p.width / 2),
  };
}

/**
 * Project the road surface at depth z, given the segment's world elevation
 * and the camera's world Y (which follows the road under the camera on
 * hills). Higher terrain projects higher on screen (smaller y).
 */
export function projectSurface(
  z: number,
  worldY: number,
  camY: number,
  p: ProjectionParams,
): { scale: number; y: number } {
  if (z <= 0) {
    throw new RangeError(`projectSurface requires z > 0, got ${z}`);
  }
  const scale = p.cameraDepth / z;
  return {
    scale,
    y: p.horizonY + scale * (camY - worldY) * (p.height / 2),
  };
}

/** Screen x for a lateral world offset at a given depth. */
export function projectOffsetX(offset: number, z: number, centerX: number, p: ProjectionParams): number {
  return centerX + (p.cameraDepth / z) * offset * (p.width / 2);
}

/**
 * Build projection params for a logical resolution. Exported so renderer and
 * tests derive identical constants.
 */
export function createProjectionParams(
  width: number,
  height: number,
  opts: { fieldOfView: number; cameraHeight: number; roadHalfWidth: number; horizonFraction: number },
): ProjectionParams {
  return {
    width,
    height,
    horizonY: Math.round(height * opts.horizonFraction),
    cameraDepth: cameraDepthFromFov(opts.fieldOfView),
    cameraHeight: opts.cameraHeight,
    roadHalfWidth: opts.roadHalfWidth,
  };
}