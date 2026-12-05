/**
 * Scene renderer: owns the layer order (spec §11):
 *   sky → (far hills → city in later phases) → ground/road → roadside → UI
 * Phase 1 draws sky + road only.
 */

import { DEFAULTS, PROJECTION, ROAD } from '../config';
import { createProjectionParams, type ProjectionParams } from '../math/projection';
import { createRoute, scenePosition, type Route } from '../world/route';
import { dayPalette, type Palette } from './palette';
import { drawRoad } from './road';

export class Renderer {
  readonly route: Route;
  readonly params: ProjectionParams;
  private palette: Palette;

  constructor() {
    this.route = createRoute(ROAD.segmentCount, ROAD.segmentLength, ROAD.dashPeriod);
    this.params = createProjectionParams(DEFAULTS.logicalWidth, DEFAULTS.logicalHeight, {
      fieldOfView: PROJECTION.fieldOfView,
      cameraHeight: PROJECTION.cameraHeight,
      roadHalfWidth: PROJECTION.roadHalfWidth,
      horizonFraction: PROJECTION.horizonFraction,
    });
    this.palette = dayPalette();
  }

  render(ctx: CanvasRenderingContext2D, travelDistance: number): void {
    const { width, height } = this.params;
    const camZ = scenePosition(travelDistance, this.route);

    // Sky first over the whole frame; ground bands paint over everything
    // below the farthest projected row, leaving no unpainted seam rows.
    ctx.fillStyle = this.palette.sky;
    ctx.fillRect(0, 0, width, height);

    // Road + ground bands (they cover everything below the horizon).
    drawRoad(ctx, {
      camZ,
      route: this.route,
      params: this.params,
      centerX: width / 2,
      palette: this.palette,
      drawDistance: ROAD.drawDistance,
      nearClip: PROJECTION.nearClip,
    });
  }
}