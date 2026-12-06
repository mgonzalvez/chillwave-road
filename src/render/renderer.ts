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

import { DEFAULTS, DETAIL_PRESETS, FEATURES, PROJECTION, ROAD, WEATHER } from '../config';
import { clamp, wrapMod } from '../math/interpolation';
import type { Settings } from '../settings';
import { createProjectionParams, type ProjectionParams } from '../math/projection';
import { createRng } from '../world/seededRandom';
import { createFeatures, type RoadsideFeature } from '../world/features';
import { elevationAt, scenePosition, segmentIndexAt, type Route } from '../world/route';
import { mixColors, paletteAt, skylinePaletteKey, type Palette } from './palette';
import { computeFrames, paintSegmentRows, resetMarkingChain, type SegmentFrame } from './road';
import { paintSegmentSprites } from './roadside';
import { buildSkyline, computeCurvatureShift, drawSkyline, type SkylineLayers } from './skyline';
import { createSprites, type SpriteSet } from './sprites';
import {
  createTraffic,
  seedPositions,
  updateTraffic,
  LANE_OFFSETS,
  type TrafficVehicle,
} from '../world/traffic';
import { SPEED } from '../config';
import {
  createPlayerState,
  updatePlayer,
  PLAYER_Z,
  type PlayerInput,
  type PlayerState,
  type TrafficSample,
} from '../sim/carPhysics';
import { resolvePlayerContacts } from '../sim/collisions';
import {
  buildPlayerSprites,
  buildVehicleSprites,
  type VehicleSprite,
} from './vehicles';
import { createLapTracker, updateLaps, type LapTracker } from '../sim/laps';
import { buildCourse, courseById, type CourseRoute } from '../world/courses';
import { Hud, gearFor, speedToKph, type HudState } from './hud';
import {
  buildFogLadder,
  createRainField,
  fogAlphaFor,
  paintRain,
  updateRainField,
  type FogLadder,
  type RainDrop,
} from './fog';
import { GANTRY_HEIGHT, GANTRY_WIDTH, buildGantry } from './gantry';
import { loadRecords, saveRecords } from '../controls/storage';
import { createRivals, gridRivals, racePosition } from '../world/rivals';
import { drawText, textWidth } from '../world/font';

/** Gantry spans this many road widths (posts just outside the shoulders). */
const GANTRY_SPAN = 2.6;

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
  route!: Route;
  private courseRoute!: CourseRoute;
  readonly params: ProjectionParams;
  private features!: RoadsideFeature[][];
  private readonly sprites: SpriteSet;
  private skyline: SkylineLayers;
  private skylineKey = '';
  private fogLadder: FogLadder | null = null;
  private fogKey = '';
  private rain: RainDrop[] | null = null;
  private skylineShift!: Float64Array;
  private stars!: Star[];
  private clouds!: Cloud[];
  private drawDistance!: number;
  private hazeOn!: boolean;
  private settings: Settings;
  private showStars = true;
  private showClouds = true;
  private showCityLights = true;
  private lastCityShift = 0;
  private readonly allTraffic: TrafficVehicle[];
  private readonly rivals: TrafficVehicle[];
  private traffic: TrafficVehicle[] = [];
  /** What the sim/painter iterate: ambient traffic (+ rivals in arcade). */
  private fleet: TrafficVehicle[] = [];
  private readonly trafficRng = createRng(DEFAULTS.worldSeed + 99);
  private readonly vehicleSprites: VehicleSprite[][];
  private readonly buckets: TrafficVehicle[][] = [];
  private readonly playerSprites = buildPlayerSprites();
  private readonly gantry = buildGantry();
  private hud: Hud | null = null;
  /** Lap state (arcade): live object, mutated in place — QA hook. */
  readonly lapTracker: LapTracker;
  private bestLapSaved = Number.POSITIVE_INFINITY; // ∞ = nothing persisted yet
  private lapsResetPending = false;
  /** Live HUD diagnostics (QA hook via window.__cwrHud). */
  readonly hudState = { drawn: false, kph: 0, lap: 1, pos: 1, field: 1 };
  private readonly hudScratch: HudState = {
    kph: 0, gear: 1, rpm: 0, lap: 1, lapTime: 0, bestLap: null, mapProgress: 0,
    courseName: '',
    pos: 1,
    field: 1,
  };
  private readonly playerState: PlayerState = (() => {
    // Start centred in a lane, not straddling the double yellow.
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    return s;
  })();
  /** Manual input, written by the app when manual drive is enabled. */
  playerInput: PlayerInput = { throttle: false, brake: false, steer: 0 };
  /** Live contact diagnostics (QA hook via window.__cwrContacts).
   *  Stable object, mutated in place so the window reference stays live. */
  /** Player screen rect in logical px (QA hook via window.__cwrPlayerRect). */
  readonly playerRect = { x: 0, y: 0, w: 0, h: 0 };
  readonly lastContact = {
    rear: false,
    side: false,
    count: 0,
    lateral: 0,
    speed: 0,
    relNearest: 0,
    latNearest: 0,
  };

  /** Current player speed, world units per second (arcade world speed). */
  get playerSpeed(): number {
    return this.playerState.speed;
  }

  constructor(settings: Settings) {
    this.settings = settings;
    this.sprites = createSprites();
    this.params = createProjectionParams(DEFAULTS.logicalWidth, DEFAULTS.logicalHeight, {
      fieldOfView: PROJECTION.fieldOfView,
      cameraHeight: PROJECTION.cameraHeight,
      roadHalfWidth: PROJECTION.roadHalfWidth,
      horizonFraction: PROJECTION.horizonFraction,
    });
    this.initWorld();
    this.skyline = this.buildSkylineFor(paletteAt(720));
    this.vehicleSprites = buildVehicleSprites();
    this.hud = new Hud(this.params.width, this.params.height, this.courseRoute.map);
    const records = loadRecords();
    this.bestLapSaved = records.bestLapSeconds ?? Number.POSITIVE_INFINITY;
    this.lapTracker = createLapTracker(this.route.length, 0, records.bestLapSeconds);
    // Traffic is created at max density and sliced: lowering the setting
    // keeps a stable subset of the same vehicles.
    this.allTraffic = createTraffic(DEFAULTS.worldSeed + 7, 12, SPEED.baseUnitsPerSecond);
    seedPositions(this.allTraffic, this.route.length);
    this.traffic = this.allTraffic.slice(0, this.settings.trafficDensity);
    // Rivals (arcade only): signature cars with names and race totals.
    this.rivals = createRivals(DEFAULTS.worldSeed + 13, SPEED.baseUnitsPerSecond);
    gridRivals(this.rivals, this.route.length, 0);
    this.fleet = this.buildFleet();
  }

  /**
   * (Re)build everything derived from the route: terrain, roadside
   * features, parallax table, and the star/cloud fields sized by the
   * detail preset. Elevation is seed-determined and identical across road
   * profiles (curve generation consumes the same RNG draws), so switching
   * profiles only changes curvature.
   */
  private initWorld(): void {
    // Courses (Phase 11): the designed top-down loop drives both the 3D
    // curvature and the map; elevation phases come from the course seed.
    const profile = courseById(this.settings.course);
    this.courseRoute = buildCourse(this.settings.course);
    this.route = this.courseRoute.route;
    this.features = createFeatures(
      createRng(DEFAULTS.worldSeed + 1),
      this.route,
      {
        postSpacing: FEATURES.postSpacing,
        postSkipChance: FEATURES.postSkipChance,
        lampSpacingMin: FEATURES.lampSpacingMin,
        lampSpacingMax: FEATURES.lampSpacingMax,
      },
      DEFAULTS.worldSeed + 5,
    );
    // Parallax from windowed local curvature (camera yaw), seam-continuous.
    // Scale is per-profile: curvy roads sway the city less per unit of
    // curvature so the horizon drift stays gentle.
    this.skylineShift = computeCurvatureShift(this.route.curves, 60, profile.shiftScale);

    const detail = DETAIL_PRESETS[this.settings.detail];
    this.drawDistance = detail.drawDistance;
    this.hazeOn = detail.haze;

    // Seeded static star field and cloud banks (no per-frame RNG).
    const starRng = createRng(DEFAULTS.worldSeed + 3);
    this.stars = Array.from({ length: detail.stars }, () => ({
      x: starRng.int(0, this.params.width - 1),
      y: starRng.int(0, this.params.horizonY - 8),
      brightness: starRng.range(0.4, 1),
    }));

    const cloudRng = createRng(DEFAULTS.worldSeed + 4);
    this.clouds = Array.from({ length: detail.clouds }, () => {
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
  }

  /** Apply a new settings object (spec §10 controls). */
  applySettings(s: Settings): void {
    const prev = this.settings;
    this.settings = s;
    if (s.course !== prev.course || s.detail !== prev.detail) {
      this.initWorld();
      this.hud?.setMap(this.courseRoute.map);
      this.hud?.markDirty();
    }
    if (s.trafficDensity !== prev.trafficDensity) {
      this.traffic = this.allTraffic.slice(0, s.trafficDensity);
      this.fleet = this.buildFleet();
    }
    // Mode switch polish: laps are measured per arcade session; the
    // persisted best lap survives. The re-anchor happens on the next
    // render frame, which is where travelDistance is known.
    if (s.mode !== prev.mode) {
      this.lapsResetPending = true;
      this.fleet = this.buildFleet();
    }
    this.hud?.setVisibility(s.hudSpeedo, s.hudTacho, s.hudMap);
    this.hud?.markDirty();
    this.showStars = s.stars;
    this.showClouds = s.clouds;
    this.showCityLights = s.cityLights;
  }

  /** Ambient slice (+ rivals in arcade): the simulated/painted fleet. */
  private buildFleet(): TrafficVehicle[] {
    return this.settings.mode === 'arcade'
      ? this.traffic.concat(this.rivals)
      : this.traffic;
  }

  /** Re-anchor lap counting to the current distance (QA `?dist=` hook). */
  reanchorLaps(travelDistance: number): void {
    this.lapTracker.crossings = Math.floor(travelDistance / this.route.length);
    this.lapTracker.laps = 0;
    this.lapTracker.lapTime = 0;
    this.lapTracker.lastLap = null;
    // A fresh race starts on the grid, level with the car.
    gridRivals(this.rivals, this.route.length, travelDistance);
  }

  /** Draw distance actually in use (debug overlay). */
  get currentDrawDistance(): number {
    return this.drawDistance;
  }

  /** Vehicles currently bucketed into the draw pass (debug overlay). */
  get currentVisibleTraffic(): number {
    return this.visibleTraffic;
  }

  /**
   * Screen-space positions of vehicles drawn last frame (diagnostics:
   * tracked frame-to-frame to measure motion smoothness).
   */
  lastVehiclePositions: {
    sx: number;
    sy: number;
    w: number;
    h: number;
    name?: string;
    key: string;
    z: number;
    k: number;
    t: number;
    speed: number;
  }[] = [];

  private visibleTraffic = 0;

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

  render(ctx: CanvasRenderingContext2D, travelDistance: number, minutes: number, dt: number): void {
    const { width, height, horizonY } = this.params;
    const palette = paletteAt(minutes);
    const camZ = scenePosition(travelDistance, this.route);
    const arcade = this.settings.mode === 'arcade';
    if (dt > 0) {
      updateTraffic(this.fleet, dt, this.route.length, {
        rng: this.trafficRng,
        camZ,
        limit: ROAD.drawDistance * this.route.segmentLength,
        player: arcade
          ? {
              pos: camZ + PLAYER_Z,
              speed: this.playerState.speed,
              laneOff: this.playerState.lateral,
            }
          : undefined,
      });
      if (arcade) {
        const segLen = this.route.segmentLength;
        const nSeg = this.route.segmentCount;
        const ahead: TrafficSample[] = [];
        // Leaders are measured from the player's NOSE, not the camera: a
        // car between camera and nose (e.g. a grid rival falling back) must
        // not be treated as a leader, or player-matches-leader and
        // phantom-leader-matches-player spiral both speeds to zero.
        const noseZ = camZ + PLAYER_Z;
        for (const v of this.fleet) {
          const rel = wrapMod(v.pos - noseZ, this.route.length);
          if (rel < 12000) ahead.push({ rel, lane: v.lane, speed: v.speed, laneOff: v.laneOff });
        }
        ahead.sort((a, b) => a.rel - b.rel);
        updatePlayer(this.playerState, dt, this.playerInput, {
          routeLength: this.route.length,
          laneOffsets: LANE_OFFSETS,
          curveAt: (pos) =>
            this.route.curves[wrapMod(Math.floor(pos / segLen), nSeg)],
          traffic: ahead,
          cruise: SPEED.baseUnitsPerSecond * this.settings.speedMultiplier,
          manual: this.settings.manualDrive,
        });
        const out = resolvePlayerContacts(
          this.playerState,
          this.fleet,
          camZ,
          this.route.length,
          this.params.roadHalfWidth,
          dt,
        );
        this.lastContact.rear = out.rear;
        this.lastContact.side = out.side;
        if (out.rear || out.side) this.lastContact.count += 1;
        this.lastContact.lateral = this.playerState.lateral;
        this.lastContact.speed = this.playerState.speed;
        // Nearest vehicle ahead, for QA of contact geometry.
        let best = Infinity;
        let relN = 0;
        let latN = 0;
        for (const v of this.fleet) {
          const rel = wrapMod(v.pos - (camZ + PLAYER_Z), this.route.length);
          if (rel > 0 && rel < 12000 && rel < best) {
            best = rel;
            relN = rel;
            latN = (this.playerState.lateral - v.laneOff) * this.params.roadHalfWidth;
          }
        }
        this.lastContact.relNearest = relN;
        this.lastContact.latNearest = latN;
        updateLaps(this.lapTracker, travelDistance, dt);
        if (
          this.lapTracker.bestLap !== null &&
          this.lapTracker.bestLap < this.bestLapSaved
        ) {
          this.bestLapSaved = this.lapTracker.bestLap;
          saveRecords({ bestLapSeconds: this.bestLapSaved });
        }
      }
    }
    const camY = PROJECTION.cameraHeight + elevationAt(this.route, camZ);

    // Mode-switch re-anchor: laps restart from wherever the car is now.
    if (this.lapsResetPending) {
      this.reanchorLaps(travelDistance);
      this.lapsResetPending = false;
    }

    // Rebuild skyline silhouettes only when the quantised palette shifts.
    const key = skylinePaletteKey(palette);
    if (key !== this.skylineKey) {
      this.skylineKey = key;
      this.skyline = this.buildSkylineFor(palette);
    }
    // Weather: fog ladder follows the palette; rain field is seeded once.
    const weather = this.settings.weather;
    const fogKey = `${key}:${weather}`;
    if (weather === 'fog' && fogKey !== this.fogKey) {
      this.fogLadder = buildFogLadder(palette);
      this.fogKey = fogKey;
    } else if (weather !== 'fog') {
      this.fogLadder = null;
      this.fogKey = fogKey;
    }
    if (weather === 'rain' && !this.rain) {
      this.rain = createRainField(DEFAULTS.worldSeed + 77, WEATHER.drops, this.params.width, this.params.height);
    }
    const fog = this.fogLadder;

    // Sky gradient over the whole frame: ground bands paint over everything
    // below the farthest projected row, so no unpainted (transparent) rows
    // remain between the skyline base and the first ground band.
    const grad = ctx.createLinearGradient(0, 0, 0, horizonY + 1);
    grad.addColorStop(0, palette.skyTop);
    grad.addColorStop(1, palette.skyBottom);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Stars (static field, no twinkle; fade in after dusk).
    if (this.showStars && palette.starAlpha > 0.02) {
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
    if (this.showClouds && palette.cloudAlpha > 0.02) {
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
    const windowGlow = this.showCityLights ? palette.windowGlow : 0;
    const lampGlow = this.showCityLights ? palette.lampGlow : 0;
    drawSkyline(ctx, this.skyline, this.params, cityShift, windowGlow);

    // Horizon haze at sunrise/sunset, in front of the city.
    if (this.hazeOn && palette.hazeAlpha > 0.02) {
      const haze = ctx.createLinearGradient(0, horizonY - 16, 0, horizonY + 1);
      const tint = mixColors(palette.skyBottom, '#ffffff', 0.25);
      haze.addColorStop(0, 'rgba(255,255,255,0)');
      haze.addColorStop(1, tint);
      ctx.globalAlpha = palette.hazeAlpha;
      ctx.fillStyle = haze;
      ctx.fillRect(0, horizonY - 16, width, 17);
      ctx.globalAlpha = 1;
    }

    // Fog horizon band: the densest fog sits at the skyline join and
    // thins downward, selling depth even before the per-row ladder.
    if (fog) {
      const band = ctx.createLinearGradient(0, horizonY - 14, 0, horizonY + 30);
      band.addColorStop(0, fog.color);
      band.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.8;
      ctx.fillStyle = band;
      ctx.fillRect(0, horizonY - 14, width, 45);
      ctx.globalAlpha = 1;
    }

    // Road + ground bands (they cover everything below the horizon).
    const n = computeFrames(
      {
        camZ,
        camY,
        route: this.route,
        params: this.params,
        drawDistance: this.drawDistance,
        nearClip: PROJECTION.nearClip,
        features: this.features,
        finishLine: arcade,
      },
      frames,
    );

    // Far → near: nearer geometry occludes farther geometry (hills, sprites).
    let prevEnd = horizonY + 1;
    const segLen = this.route.segmentLength;
    const baseIndex = Math.floor(camZ / segLen);
    const frac = camZ - baseIndex * segLen;
    this.bucketTraffic(camZ, frac, n, segLen);
    resetMarkingChain();
    this.lastVehiclePositions.length = 0;
    // Chase cam: the camera pans partially with the player's lateral offset.
    const camX = arcade ? this.playerState.lateral * this.params.roadHalfWidth * 0.8 : 0;
    // The player sits PLAYER_Z ahead of the camera: paint it inside the
    // far→near loop at its own depth bucket so vehicles CLOSER than the
    // chase distance occlude it (drawing it last made nearer cars vanish
    // behind its sprite = ghost interpenetration).
    const kPlayer = Math.floor((PLAYER_Z + frac) / segLen);
    for (let k = n - 1; k >= 0; k--) {
      prevEnd = paintSegmentRows(
        ctx,
        { route: this.route, params: this.params, palette, camX, fog },
        frames[k],
        prevEnd,
      );
      paintSegmentSprites(
        ctx,
        this.params,
        this.sprites,
        frames[k],
        lampGlow,
        palette.lampGlow,
        fog,
      );
      if (arcade && frames[k].finishOn) this.drawGantry(ctx, frames[k], camX);
      this.paintTraffic(ctx, k, camZ, camY, palette.lampGlow, camX);
      if (arcade && k === kPlayer) this.drawPlayer(ctx, camZ, camY, palette.lampGlow, camX);
    }
    if (arcade && kPlayer >= n) this.drawPlayer(ctx, camZ, camY, palette.lampGlow, camX);

    // Rain streaks over the whole scene, under the HUD.
    if (weather === 'rain' && this.rain) {
      if (dt > 0) updateRainField(this.rain, dt, width, height);
      paintRain(ctx, this.rain);
    }

    // Arcade HUD: last on top of everything (gauges, map, lap strip).
    if (arcade && this.hud) {
      const kph = speedToKph(this.playerState.speed);
      const gi = gearFor(kph);
      const s = this.hudScratch; // reused: no per-frame allocation
      s.kph = Math.round(kph);
      s.gear = gi.gear;
      s.rpm = gi.rpm;
      s.lap = this.lapTracker.laps + 1;
      s.lapTime = this.lapTracker.lapTime;
      s.bestLap = this.lapTracker.bestLap;
      s.mapProgress = wrapMod(camZ + PLAYER_Z, this.route.length) / this.route.length;
      s.courseName = courseById(this.settings.course).name;
      const race = racePosition(travelDistance, this.rivals);
      s.pos = race.pos;
      s.field = race.field;
      this.hud.update(s, dt);
      ctx.drawImage(this.hud.canvas, 0, 0);
    }
    this.hudState.drawn = arcade;
    this.hudState.kph = Math.round(speedToKph(this.playerState.speed));
    this.hudState.lap = this.lapTracker.laps + 1;
    this.hudState.pos = this.hudScratch.pos;
    this.hudState.field = this.hudScratch.field;
  }

  /**
   * Start gantry at the seam segment: posts straddle the road, banner sits
   * above it. Projected from the frame's near edge like roadside sprites,
   * so hills and depth ordering stay consistent (drawn before that
   * bucket's traffic: cars pass under the banner).
   */
  private drawGantry(
    ctx: CanvasRenderingContext2D,
    f: SegmentFrame,
    camX: number,
  ): void {
    const p = this.params;
    const halfW = p.width / 2;
    const cx = p.width / 2 - (f.xOffN + camX) * f.scaleN * halfW;
    const hwRoad = f.scaleN * p.roadHalfWidth * halfW;
    const screenW = Math.round(hwRoad * GANTRY_SPAN);
    if (screenW < 10) return; // too small to read; skip cleanly
    const screenH = Math.round(screenW * (GANTRY_HEIGHT / GANTRY_WIDTH));
    const sx = Math.round(cx - screenW / 2);
    const sy = Math.round(f.yN - screenH);
    ctx.drawImage(this.gantry, sx, sy, screenW, screenH);
  }

  /**
   * Headlight pool (night): a widening warm glow projected on the road
   * AHEAD of a vehicle (up-screen = farther depth). Painted before the
   * vehicle sprite inside the far→near pass, so nearer segments still
   * occlude it and the car sits on top of its own light.
   */
  private paintHeadlightPool(
    ctx: CanvasRenderingContext2D,
    cx: number,
    sy: number,
    screenW: number,
    h: number,
    darkness: number,
  ): void {
    ctx.fillStyle = '#ffd27a';
    for (let i = 0; i < 3; i++) {
      const w = Math.max(2, Math.round(screenW * (0.7 + i * 0.55)));
      const y = Math.round(sy - (i + 1) * h * 0.32);
      const hh = Math.max(1, Math.round(h * 0.34));
      ctx.globalAlpha = darkness * 0.11 * (1 - i * 0.22);
      ctx.fillRect(Math.round(cx - w / 2), y - hh, w, hh);
    }
    ctx.globalAlpha = 1;
  }

  /** Draw the player car (arcade mode): chase view, lean frames, brakes. */
  private drawPlayer(
    ctx: CanvasRenderingContext2D,
    camZ: number,
    camY: number,
    darkness: number,
    camX: number,
  ): void {
    const st = this.playerState;
    const p = this.params;
    const halfW = p.width / 2;
    const halfH = p.height / 2;
    const scale = p.cameraDepth / PLAYER_Z;
    const segLen = this.route.segmentLength;
    const nSeg = this.route.segmentCount;
    const pos = camZ + PLAYER_Z;
    const seg = wrapMod(Math.floor(pos / segLen), nSeg);
    const t = (pos - seg * segLen) / segLen;
    const elevA = this.route.elevations[seg];
    const elevB = this.route.elevations[(seg + 1) % nSeg];
    const worldY = elevA + (elevB - elevA) * t;
    const y = p.horizonY + scale * (camY - worldY) * halfH;
    // Chase cam: pan the road centre 80% opposite the steer and place the
    // car at its true lateral offset; the net sprite motion vs the unpanned
    // centre is the remaining 20% (AGENTS invariant 12). The curve-offset
    // integrator keeps the car on the road centreline through bends.
    let xi = 0;
    let dxi = 0;
    const pSteps = Math.floor(PLAYER_Z / segLen);
    for (let i = 0; i < pSteps; i++) {
      dxi += this.route.curves[(wrapMod(Math.floor(pos / segLen) - pSteps + i + nSeg, nSeg))];
      xi += dxi;
    }
    dxi += this.route.curves[seg]; // row interpolation includes the current curve
    xi += dxi * ((pos - seg * segLen) / segLen); // linear, matches the rows
    const x =
      p.width / 2 - (xi + camX) * scale * halfW +
      st.lateral * p.roadHalfWidth * scale * halfW;
    const screenW = Math.max(1, Math.round(this.playerSprites.worldW * scale * halfW));
    const screenH = Math.max(1, Math.round(this.playerSprites.worldH * scale * halfH));
    // Bump impulse: damped lateral nudge of the sprite on side contacts.
    const bumpX =
      st.bump.dir !== 0
        ? Math.sin(st.bump.t * 40) * st.bump.mag * 5 * st.bump.dir
        : 0;
    const sx = Math.round(x - screenW / 2 + bumpX);
    const sy = Math.round(y - screenH);
    this.playerRect.x = sx;
    this.playerRect.y = sy;
    this.playerRect.w = screenW;
    this.playerRect.h = screenH;

    if (darkness > 0.15) {
      this.paintHeadlightPool(ctx, sx + screenW / 2, sy, screenW, screenH, darkness);
    }
    const shadowH = Math.max(1, Math.round(screenH * 0.08));
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#000000';
    ctx.fillRect(sx - 1, Math.round(y) - shadowH + 1, screenW + 2, shadowH);
    ctx.globalAlpha = 1;

    const frame =
      st.steerVisual < -0.33
        ? this.playerSprites.day.left
        : st.steerVisual > 0.33
          ? this.playerSprites.day.right
          : this.playerSprites.day.straight;
    ctx.drawImage(frame, sx, sy, screenW, screenH);
    if (darkness > 0.02) {
      const nframe =
        st.steerVisual < -0.33
          ? this.playerSprites.night.left
          : st.steerVisual > 0.33
            ? this.playerSprites.night.right
            : this.playerSprites.night.straight;
      ctx.globalAlpha = darkness;
      ctx.drawImage(nframe, sx, sy, screenW, screenH);
      ctx.globalAlpha = 1;
    }

    if (st.braking) {
      const u = screenW / this.playerSprites.spriteW;
      const v = screenH / this.playerSprites.spriteH;
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#ff5a4a';
      for (const [tx, ty, tw, th] of this.playerSprites.tailLights) {
        ctx.fillRect(sx + tx * u, sy + ty * v, tw * u, th * v);
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Assign visible vehicles to their segment buckets (reused arrays). */
  private bucketTraffic(camZ: number, frac: number, n: number, segLen: number): void {
    for (let i = 0; i < n; i++) {
      if (!this.buckets[i]) this.buckets[i] = [];
      this.buckets[i].length = 0;
    }
    const limit = n * segLen;
    let visible = 0;
    for (const v of this.fleet) {
      const rel = wrapMod(v.pos - camZ, this.route.length);
      if (rel >= limit) continue;
      const k = Math.floor((rel + frac) / segLen);
      if (k >= 0 && k < n) {
        this.buckets[k].push(v);
        visible++;
      }
    }
    this.visibleTraffic = visible;
  }

  /** Draw one bucket far→near inside the segment pass.
   *
   *  Vehicle screen geometry is projected DIRECTLY from its depth (rel),
   *  not from a segment frame: deriving scale/offsets from frames[k] made
   *  positions flap ±2-3 px whenever the bucket index alternated between
   *  adjacent frames (the "jittery ghost" bug). The bucket index only
   *  orders occlusion here, never geometry. */
  private paintTraffic(
    ctx: CanvasRenderingContext2D,
    k: number,
    camZ: number,
    camY: number,
    darkness: number,
    camX: number,
  ): void {
    const bucket = this.buckets[k];
    if (!bucket || bucket.length === 0) return;
    const p = this.params;
    const halfW = p.width / 2;
    const halfH = p.height / 2;
    const segLen = this.route.segmentLength;
    const baseIndex = Math.floor(camZ / segLen);
    const nSeg = this.route.segmentCount;

    // Farthest first within the bucket.
    bucket.sort((a, b) => b.pos - a.pos);

    for (const v of bucket) {
      const sprite = this.vehicleSprites[v.cls][v.color];
      const rel = wrapMod(v.pos - camZ, this.route.length);
      if (rel <= 0) continue;

      // Direct projection from depth: continuous by construction.
      const scale = p.cameraDepth / rel;
      const steps = Math.floor(rel / segLen);
      const t2 = (rel - steps * segLen) / segLen;
      const seg = (baseIndex + steps) % nSeg;
      const elevA = this.route.elevations[seg];
      const elevB = this.route.elevations[(seg + 1) % nSeg];
      const worldY = elevA + (elevB - elevA) * t2;
      const y = p.horizonY + scale * (camY - worldY) * halfH;

      // Lateral curve offset: re-run the road integrator from the camera to
      // the vehicle's depth (≤ draw-distance segments; cheap at ≤8 vehicles).
      let x = 0;
      let dx = 0;
      for (let i = 0; i < steps; i++) {
        dx += this.route.curves[(baseIndex + i) % nSeg];
        x += dx;
      }
      // Match the road rows exactly: linear in t2 with the current
      // segment's curve already in dx (see computeFrames integrator order).
      dx += this.route.curves[seg];
      x += dx * t2;

      // Same chase-cam convention as the road rows: pan opposite the
      // player's steer, lane offsets at full screen scale. Without the camX
      // term nearby traffic sat up to ~130px off the road (shoulder/grass)
      // and contact no longer lined up with the player sprite.
      const cx =
        p.width / 2 - (x + camX) * scale * halfW +
        v.laneOff * p.roadHalfWidth * scale * halfW;

      // LOD clamp: distant cars keep a readable minimum size instead of
      // vanishing into sub-pixel specks long before the draw distance.
      // Width scales with halfW (the road's horizontal scale) so cars stay
      // lane-proportionate at every depth.
      const s = Math.max(scale, 2 / (sprite.worldH * halfH));
      const drawH = sprite.worldH * s * halfH;
      const screenW = Math.max(1, Math.round(sprite.worldW * s * halfW));
      const h = Math.max(1, Math.round(drawH));
      const sx = Math.round(cx - screenW / 2);
      const sy = Math.round(y - h);

      // Headlight pool at night (ahead of the car, on the road).
      if (darkness > 0.15) {
        this.paintHeadlightPool(ctx, sx + screenW / 2, sy, screenW, h, darkness);
      }

      // Ground shadow first, so the vehicle sits on the road.
      const shadowH = Math.max(1, Math.round(drawH * 0.08));
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = '#000000';
      ctx.fillRect(sx - 1, Math.round(y) - shadowH + 1, screenW + 2, shadowH);
      ctx.globalAlpha = 1;

      const dayAlpha = 1 - darkness;
      if (dayAlpha > 0.02) ctx.drawImage(sprite.day, sx, sy, screenW, h);
      this.lastVehiclePositions.push({
        sx,
        sy,
        w: screenW,
        h,
        name: v.name,
        key: `${v.cls}:${v.color}:${v.lane}`,
        z: rel,
        k,
        t: t2,
        speed: v.speed,
      });
      if (darkness > 0.02) {
        ctx.globalAlpha = darkness;
        ctx.drawImage(sprite.night, sx, sy, screenW, h);
        ctx.globalAlpha = 1;
        // Taillight glow: two small red cores at the rear corners.
        const glow = Math.max(1, Math.round(drawH * 0.12));
        ctx.globalAlpha = darkness * 0.5;
        ctx.fillStyle = '#ff5a4a';
        ctx.fillRect(sx, sy + h - glow, glow, glow);
        ctx.fillRect(sx + screenW - glow, sy + h - glow, glow, glow);
        ctx.globalAlpha = 1;
      }
      // Depth fog on the vehicle body.
      if (this.fogLadder) {
        const fa = fogAlphaFor(scale);
        if (fa > 0.05) {
          ctx.globalAlpha = fa;
          ctx.fillStyle = this.fogLadder.color;
          ctx.fillRect(sx, sy, screenW, h);
          ctx.globalAlpha = 1;
        }
      }
      // Rival name tags: only once the car is big enough to read.
      if (v.name !== undefined && screenW >= 10) {
        const tag = v.name;
        ctx.globalAlpha = 0.85;
        drawText(
          ctx,
          Math.round(sx + screenW / 2 - textWidth(tag) / 2),
          sy - 7,
          tag,
          '#f2ead8',
        );
        ctx.globalAlpha = 1;
      }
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