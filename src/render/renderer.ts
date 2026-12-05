/**
 * Scene renderer: owns the layer order (spec §11):
 *   sky → (far hills → city in Phase 3) → road/ground → roadside sprites
 * Phase 2 adds curves, hills, and projected roadside features.
 */

import { DEFAULTS, FEATURES, PROJECTION, ROAD, TERRAIN } from '../config';
import { createProjectionParams, type ProjectionParams } from '../math/projection';
import { createFeatures, type RoadsideFeature } from '../world/features';
import { createRng } from '../world/seededRandom';
import { createRoute, elevationAt, scenePosition, segmentIndexAt, type Route } from '../world/route';
import { dayPalette, type Palette } from './palette';
import { computeFrames, paintSegmentRows, type SegmentFrame } from './road';
import { paintSegmentSprites } from './roadside';
import { buildSkyline, computeCurvatureShift, drawSkyline, type SkylineLayers } from './skyline';
import { createSprites, type SpriteSet } from './sprites';

const frames: SegmentFrame[] = [];

export class Renderer {
  readonly route: Route;
  readonly params: ProjectionParams;
  private readonly features: RoadsideFeature[][];
  private readonly sprites: SpriteSet;
  private readonly skyline: SkylineLayers;
  private readonly skylineShift: Float64Array;
  private palette: Palette;

  constructor() {
    this.route = createRoute({
      seed: DEFAULTS.worldSeed,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: TERRAIN.maxCurve,
      hillAmps: TERRAIN.hillAmps,
    });
    this.features = createFeatures(
      createRng(DEFAULTS.worldSeed + 1),
      this.route,
      {
        postSpacing: FEATURES.postSpacing,
        postSkipChance: FEATURES.postSkipChance,
        lampSpacingMin: FEATURES.lampSpacingMin,
        lampSpacingMax: FEATURES.lampSpacingMax,
      },
    );
    this.sprites = createSprites();
    this.params = createProjectionParams(DEFAULTS.logicalWidth, DEFAULTS.logicalHeight, {
      fieldOfView: PROJECTION.fieldOfView,
      cameraHeight: PROJECTION.cameraHeight,
      roadHalfWidth: PROJECTION.roadHalfWidth,
      horizonFraction: PROJECTION.horizonFraction,
    });
    this.palette = dayPalette();
    this.skyline = buildSkyline(DEFAULTS.worldSeed + 2, {
      hillColor: this.palette.hill,
      farCityColor: this.palette.farCity,
      facades: this.palette.midFacades,
      windowColor: this.palette.midWindow,
      roofColor: this.palette.midRoof,
    });
    // Parallax from windowed local curvature (camera yaw), seam-continuous.
    // 40 px per unit of windowed curvature keeps the city gently aligned
    // with bends (~10–15 px at mid-curve) without ever sliding like a banner.
    this.skylineShift = computeCurvatureShift(this.route.curves, 60, 40);
  }

  /** Current mid-layer parallax shift in px (debug/QA). */
  get currentCityShift(): number {
    return this.lastCityShift;
  }

  private lastCityShift = 0;

  render(ctx: CanvasRenderingContext2D, travelDistance: number): void {
    const { width, height } = this.params;
    const camZ = scenePosition(travelDistance, this.route);
    const camY = PROJECTION.cameraHeight + elevationAt(this.route, camZ);

    // Sky first over the whole frame; ground bands paint over everything
    // below the farthest projected row, leaving no unpainted seam rows.
    ctx.fillStyle = this.palette.sky;
    ctx.fillRect(0, 0, width, height);

    // Perpetual city: hills → far city → mid city, parallax from curvature.
    const cityShift = this.skylineShift[segmentIndexAt(camZ, this.route)];
    this.lastCityShift = cityShift;
    drawSkyline(ctx, this.skyline, this.params, cityShift);

    const n = computeFrames(
      {
        camZ,
        camY,
        route: this.route,
        params: this.params,
        drawDistance: ROAD.drawDistance,
        nearClip: PROJECTION.nearClip,
        features: this.features,
      },
      frames,
    );

    // Far → near: nearer geometry occludes farther geometry (hills, sprites).
    for (let k = n - 1; k >= 0; k--) {
      paintSegmentRows(ctx, { route: this.route, params: this.params, palette: this.palette }, frames[k]);
      paintSegmentSprites(ctx, this.params, this.sprites, frames[k]);
    }
  }
}