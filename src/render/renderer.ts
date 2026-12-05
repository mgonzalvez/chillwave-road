/**
 * Scene renderer: owns the layer order (spec §11):
 *   sky gradient → stars → sun/moon → clouds → hills → far city → mid city
 *   (+ window glow) → horizon haze → road/ground → roadside sprites (+ lamp
 *   glow)
 *
 * The palette is sampled per frame from the simulated clock. Skyline
 * silhouettes live on offscreen canvases; they are rebuilt only when the
 * quantised skyline palette changes (throttled by `skylinePaletteKey`), so
 * night lighting follows each phase without per-frame rasterisation cost.
 */

import { DEFAULTS, FEATURES, PROJECTION, ROAD, TERRAIN } from '../config';
import { clamp } from '../math/interpolation';
import { createProjectionParams, type ProjectionParams } from '../math/projection';
import { createRng } from '../world/seededRandom';
import { createFeatures, type RoadsideFeature } from '../world/features';
import { createRoute, elevationAt, scenePosition, segmentIndexAt, type Route } from '../world/route';
import { mixColors, paletteAt, skylinePaletteKey, type Palette } from './palette';
import { computeFrames, paintSegmentRows, type SegmentFrame } from './road';
import { paintSegmentSprites } from './roadside';
import { buildSkyline, computeCurvatureShift, drawSkyline, type SkylineLayers } from './skyline';
import { createSprites, type SpriteSet } from './sprites';

const frames: SegmentFrame[] = [];

interface Star {
  x: number;
  y: number;
  brightness: number;
}

interface Cloud {
  x: number;
  y: number;
  rects: { dx: number; dy: number; w: number; h: number }[];
}

export class Renderer {
  readonly route: Route;
  readonly params: ProjectionParams;
  private readonly features: RoadsideFeature[][];
  private readonly sprites: SpriteSet;
  private skyline: SkylineLayers;
  private skylineKey = '';
  private readonly skylineShift: Float64Array;
  private readonly stars: Star[];
  private readonly clouds: Cloud[];
  private lastCityShift = 0;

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

    // Seeded static star field and cloud banks (no per-frame RNG).
    const starRng = createRng(DEFAULTS.worldSeed + 3);
    this.stars = Array.from({ length: 110 }, () => ({
      x: starRng.int(0, this.params.width - 1),
      y: starRng.int(0, this.params.horizonY - 8),
      brightness: starRng.range(0.4, 1),
    }));

    const cloudRng = createRng(DEFAULTS.worldSeed + 4);
    this.clouds = Array.from({ length: 7 }, () => {
      const w = cloudRng.int(16, 34);
      const rects = [
        { dx: 0, dy: 0, w, h: cloudRng.int(3, 4) },
        { dx: cloudRng.int(2, 6), dy: -cloudRng.int(2, 3), w: cloudRng.int(8, Math.max(9, w - 8)), h: 3 },
        { dx: cloudRng.int(4, 10), dy: -cloudRng.int(4, 5), w: cloudRng.int(5, 10), h: 2 },
      ];
      return {
        x: cloudRng.int(0, 767),
        y: cloudRng.int(12, this.params.horizonY - 34),
        rects,
      };
    });

    // Parallax from windowed local curvature (camera yaw), seam-continuous.
    // 40 px per unit of windowed curvature keeps the city gently aligned
    // with bends (~10–15 px at mid-curve) without ever sliding like a banner.
    this.skylineShift = computeCurvatureShift(this.route.curves, 60, 40);
    this.skyline = this.buildSkylineFor(paletteAt(720));
  }

  private buildSkylineFor(p: Palette): SkylineLayers {
    return buildSkyline(DEFAULTS.worldSeed + 2, {
      hillColor: p.hill,
      farCityColor: p.farCity,
      facades: p.facades,
      windowColor: p.midWindow,
      roofColor: p.midRoof,
    });
  }

  /** Current mid-layer parallax shift in px (debug/QA). */
  get currentCityShift(): number {
    return this.lastCityShift;
  }

  render(ctx: CanvasRenderingContext2D, travelDistance: number, minutes: number): void {
    const { width, horizonY } = this.params;
    const palette = paletteAt(minutes);
    const camZ = scenePosition(travelDistance, this.route);
    const camY = PROJECTION.cameraHeight + elevationAt(this.route, camZ);

    // Rebuild skyline silhouettes only when the quantised palette shifts.
    const key = skylinePaletteKey(palette);
    if (key !== this.skylineKey) {
      this.skylineKey = key;
      this.skyline = this.buildSkylineFor(palette);
    }

    // Sky gradient.
    const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 1);
    grad.addColorStop(0, palette.skyTop);
    grad.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, horizonY + 1);

    // Stars (static field, no twinkle; fade in after dusk).
    if (palette.starAlpha > 0.02) {
      ctx.fillStyle = '#e8ecf2';
      for (const s of this.stars) {
        ctx.globalAlpha = palette.starAlpha * s.brightness;
        ctx.fillRect(s.x, s.y, 1, 1);
      }
      ctx.globalAlpha = 1;
    }

    // Sun and moon on gentle arcs, faded near the horizon.
    this.drawCelestial(ctx, palette);

    // Cloud banks with independent slow drift.
    if (palette.cloudAlpha > 0.02) {
      const drift = minutes * 0.5;
      ctx.fillStyle = palette.cloud;
      ctx.globalAlpha = palette.cloudAlpha;
      for (const c of this.clouds) {
        const cx = ((c.x + drift) % 768 + 768) % 768;
        for (const k of [-1, 0, 1]) {
          const bx = cx + k * 768;
          if (bx > width || bx + 40 < 0) continue;
          for (const r of c.rects) ctx.fillRect(bx + r.dx, c.y + r.dy, r.w, r.h);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Perpetual city: hills → far city → mid city (+ window glow).
    const cityShift = this.skylineShift[segmentIndexAt(camZ, this.route)];
    this.lastCityShift = cityShift;
    drawSkyline(ctx, this.skyline, this.params, cityShift, palette.windowGlow);

    // Horizon haze at sunrise/sunset, in front of the city.
    if (palette.hazeAlpha > 0.02) {
      const haze = ctx.createLinearGradient(0, horizonY - 16, 0, horizonY + 1);
      const tint = mixColors(palette.skyBottom, '#ffffff', 0.25);
      haze.addColorStop(0, 'rgba(255,255,255,0)');
      haze.addColorStop(1, tint);
      ctx.globalAlpha = palette.hazeAlpha;
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizonY - 16, width, 17);
      ctx.globalAlpha = 1;
    }

    // Road + ground bands (they cover everything below the horizon).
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
      paintSegmentRows(ctx, { route: this.route, params: this.params, palette }, frames[k]);
      paintSegmentSprites(ctx, this.params, this.sprites, frames[k], palette.lampGlow);
    }
  }

  /** Pixel-disc sun/moon with palette-driven tint and horizon fade. */
  private drawCelestial(ctx: CanvasRenderingContext2D, palette: Palette): void {
    const { width, horizonY } = this.params;
    const minutes = palette.t;

    // Sun: 05:30 → 19:30.
    const sunT = (minutes - 330) / 840;
    if (sunT > 0 && sunT < 1) {
      const elev = Math.sin(Math.PI * sunT);
      const x = Math.round(30 + (width - 60) * sunT);
      const y = Math.round(horizonY - 6 - elev * (horizonY - 26));
      const alpha = clamp(elev * 3, 0, 1);
      this.drawDisc(ctx, x, y, 4, palette.sun, alpha);
      this.drawDisc(ctx, x, y, 2, mixColors(palette.sun, '#ffffff', 0.55), alpha);
    }

    // Moon: 19:30 → 05:30 (wraps midnight).
    const moonT = ((((minutes - 1170) % 1440) + 1440) % 1440) / 600;
    if (moonT > 0 && moonT < 1) {
      const elev = Math.sin(Math.PI * moonT);
      const x = Math.round(40 + (width - 80) * moonT);
      const y = Math.round(horizonY - 8 - elev * (horizonY - 34));
      const alpha = clamp(elev * 3, 0, 1);
      this.drawDisc(ctx, x, y, 3, palette.moon, alpha);
      this.drawDisc(ctx, x, y, 1, mixColors(palette.moon, '#ffffff', 0.3), alpha);
    }
  }

  private drawDisc(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    color: string,
    alpha: number,
  ): void {
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    for (let dy = -r; dy <= r; dy++) {
      const w = Math.floor(Math.sqrt(r * r - dy * dy));
      ctx.fillRect(cx - w, cy + dy, 2 * w + 1, 1);
    }
    ctx.globalAlpha = 1;
  }
}