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
import { themeById, type ThemeDef } from './themes';
import { computeFrames, paintSegmentRows, resetMarkingChain, type SegmentFrame } from './road';
import {
  bucketFleet,
  paintTrafficBucket,
  resetRects,
  trimRects,
  type TrafficPaint,
  type VehicleRect,
} from './trafficRender';
import { drawPlayerCar, type PlayerPaint } from './playerRender';
import { paintSegmentSprites } from './roadside';
import { buildSkyline, computeCurvatureShift, drawSkyline, type SkylineLayers } from './skyline';
import { createSprites, type SpriteSet } from './sprites';
import {
  createTraffic,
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
import { createLapTracker, reanchorTracker, updateLaps, type LapTracker } from '../sim/laps';
import {
  NITRO_MULT,
  createNitro,
  setNitroHeld as setNitroHeldState,
  updateNitro,
  type NitroState,
} from '../sim/nitro';
import { createStepper, SIM_STEP, type Stepper } from '../sim/timestep';
import { buildCourse, courseById, COURSE_IDS, type CourseId, type CourseRoute } from '../world/courses';
import { SimPeriodTimer } from '../world/trackRotation';
import { Hud, gearFor, speedToKph, type HudState } from './hud';
import {
  buildFogLadder,
  createRainField,
  paintRain,
  updateRainField,
  type FogLadder,
  type RainDrop,
} from './fog';
import { GANTRY_HEIGHT, GANTRY_WIDTH, buildGantry } from './gantry';
import { loadRecords, saveRecords } from '../controls/storage';
import { createRivals, gridRivals, racePosition } from '../world/rivals';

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
  /** Active color theme (keyframes + HUD accent). */
  private theme!: ThemeDef;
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
  /** Rivals re-form on the grid: mode switch, manual course change, QA jump.
   *  NOT on track rotation — teleporting a mid-race racer lies about the
   *  race (invariant 15) and drops them on top of the player. */
  private regridPending = false;
  // ---- Track rotation (Phase 13.3) -------------------------------------
  /** Steps advanced from the user's chosen course (session-local). */
  private courseOffset = 0;
  /** Lap crossing fired; the advance happens at the top of the next frame. */
  private courseAdvancePending = false;
  /** Seconds left on the arcade "NOW ENTERING <track>" toast. */
  private courseToastT = 0;
  /** Screensaver trigger: advance every 2 simulated days. */
  private readonly rotationTimer = new SimPeriodTimer(2 * 1440);
  private lastClockMinutes: number | null = null;
  private readonly stepper: Stepper = createStepper();
  /** Live HUD diagnostics (QA hook via window.__cwrHud). */
  readonly hudState = { drawn: false, kph: 0, lap: 1, pos: 1, field: 1, courseId: '', routeLength: 0 };
  private readonly hudScratch: HudState = {
    kph: 0, gear: 1, rpm: 0, lap: 1, lapTime: 0, bestLap: null, mapProgress: 0,
    courseName: '',
    pos: 1,
    field: 1,
    toast: null,
    nitro: 1,
    boosting: false,
  };
  private readonly playerState: PlayerState = (() => {
    // Start centred in a lane, not straddling the double yellow.
    const s = createPlayerState(2);
    s.lateral = LANE_OFFSETS[2];
    return s;
  })();
  /** Manual input, written by the app when manual drive is enabled. */
  playerInput: PlayerInput = { throttle: false, brake: false, steer: 0 };
  /** Nitro bottle (arcade only): live object, mutated in place — QA hook. */
  readonly nitro: NitroState = createNitro();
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

  /** Nitro input edge (app: held N/Shift key or the bottle button). */
  setNitroHeld(held: boolean): void {
    if (this.settings.mode !== 'arcade') return;
    setNitroHeldState(this.nitro, held);
  }

  /** Current player speed, world units per second (arcade world speed). */
  get playerSpeed(): number {
    return this.playerState.speed;
  }

  constructor(settings: Settings) {
    this.settings = settings;
    this.theme = themeById(settings.theme);
    this.sprites = createSprites();
    this.params = createProjectionParams(DEFAULTS.logicalWidth, DEFAULTS.logicalHeight, {
      fieldOfView: PROJECTION.fieldOfView,
      cameraHeight: PROJECTION.cameraHeight,
      roadHalfWidth: PROJECTION.roadHalfWidth,
      horizonFraction: PROJECTION.horizonFraction,
    });
    this.initWorld();
    this.skyline = this.buildSkylineFor(paletteAt(720, this.theme.keyframes));
    this.vehicleSprites = buildVehicleSprites();
    // Paint contexts reused per frame (no per-frame object allocation).
    this.trafficPaint = {
      route: this.route,
      params: this.params,
      darkness: 0,
      camX: 0,
      camZ: 0,
      camY: 0,
      fog: null,
      vehicleSprites: this.vehicleSprites,
    };
    this.playerPaint = {
      route: this.route,
      params: this.params,
      sprites: this.playerSprites,
      state: this.playerState,
      camZ: 0,
      camY: 0,
      camX: 0,
      darkness: 0,
      rect: this.playerRect,
      flame: 0,
      flameT: 0,
    };
    this.hud = new Hud(this.params.width, this.params.height, this.courseRoute.map, this.theme.accent);
    const records = loadRecords();
    this.bestLapSaved = records.bestLapSeconds ?? Number.POSITIVE_INFINITY;
    this.lapTracker = createLapTracker(this.route.length, 0, records.bestLapSeconds);
    // Traffic is created at max density and sliced: lowering the setting
    // keeps a stable subset of the same vehicles.
    this.allTraffic = createTraffic(
      DEFAULTS.worldSeed + 7,
      12,
      SPEED.baseUnitsPerSecond,
      this.route.length,
    );
    this.traffic = this.allTraffic.slice(0, this.settings.trafficDensity);
    // Rivals (arcade only): signature cars with names and race totals.
    this.rivals = createRivals(
      DEFAULTS.worldSeed + 13,
      SPEED.baseUnitsPerSecond,
      this.route.length,
    );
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
    // Track rotation advances the *effective* course; the user's selection
    // is never rewritten.
    const courseId = this.effectiveCourseId();
    const profile = courseById(courseId);
    this.courseRoute = buildCourse(courseId);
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
    // Course switch swaps the route length: laps must re-anchor (and the
    // grid re-form) against the new loop, same as a mode switch. A manual
    // choice also restarts the rotation cycle from the new selection.
    if (s.course !== prev.course) {
      this.lapsResetPending = true;
      this.regridPending = true;
      this.courseOffset = 0;
      this.rotationTimer.reset();
      this.lastClockMinutes = null;
    }
    if (s.trackRotation !== prev.trackRotation) {
      this.rotationTimer.reset();
      this.lastClockMinutes = null;
    }
    if (s.theme !== prev.theme) {
      // The quantised skyline key changes with the palette, so silhouettes
      // and the fog ladder rebuild on the next frame by themselves.
      this.theme = themeById(s.theme);
      this.hud?.setAccent(this.theme.accent);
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
      this.regridPending = true;
      // A held nitro input must not survive the mode switch: the screensaver
      // has no bottle, and returning to arcade must not auto-boost.
      setNitroHeldState(this.nitro, false);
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

  /**
   * The course the session actually runs: the user's selection advanced by
   * the rotation offset. Rotation is session-local — the selection (and
   * its persisted value) is never rewritten, so the settings panel stays
   * truthful and every session starts on the chosen course.
   */
  private effectiveCourseId(): CourseId {
    const ids = COURSE_IDS;
    const i = ids.indexOf(this.settings.course);
    return ids[(i + this.courseOffset) % ids.length];
  }

  /**
   * Advance the track rotation: rebuild the world on the next course, swap
   * the HUD map, and re-anchor laps on the new loop (via lapsResetPending,
   * handled at the top of the next frame) — but do NOT re-grid: rivals are
   * mid-race and keep racing (invariant 15). Arcade also gets the toast.
   * Screensaver rotates silently.
   */
  advanceCourse(): void {
    this.courseOffset = (this.courseOffset + 1) % COURSE_IDS.length;
    this.initWorld();
    this.hud?.setMap(this.courseRoute.map);
    this.hud?.markDirty();
    this.lapsResetPending = true;
    if (this.settings.mode === 'arcade') this.courseToastT = 2.5;
  }

  /** Re-anchor lap counting to the current distance (QA `?dist=` hook).
   *  `regrid` re-forms the rival grid (fresh race); track rotation passes
   *  false so mid-race rivals keep racing instead of teleporting. */
  reanchorLaps(travelDistance: number, regrid = true): void {
    // The tracker follows the *live* route length: a course switch changes
    // it, and crossings anchored to the old loop would lie.
    reanchorTracker(this.lapTracker, this.route.length, travelDistance);
    if (regrid) {
      // A fresh race starts on the grid, staggered behind the nose.
      gridRivals(this.rivals, this.route.length, travelDistance);
    }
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
  lastVehiclePositions: VehicleRect[] = [];
  private readonly trafficPaint: TrafficPaint;
  private readonly playerPaint: PlayerPaint;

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

  /**
   * One fixed-timestep simulation step: traffic AI, player physics,
   * contacts and laps. `camZ` is the camera's loop position for this frame
   * (kinematic travelDistance advances in the app, not here).
   */
  private stepSim(dt: number, camZ: number, travelDistance: number, arcade: boolean): void {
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
      // Nitro burns on the fixed step: drain/refill are frame-rate proof.
      const boosting = updateNitro(this.nitro, dt);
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
        cruise: SPEED.baseUnitsPerSecond *
          this.settings.speedMultiplier *
          (boosting ? NITRO_MULT : 1),
        manual: this.settings.manualDrive,
        race: true,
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
      const lapEvent = updateLaps(this.lapTracker, travelDistance, dt);
      if (lapEvent.crossed && this.settings.trackRotation === 'auto') {
        // A lap boundary is the clean moment for a track change: route,
        // map, grid and lap anchors all reset there (next frame).
        this.courseAdvancePending = true;
      }
      if (
        this.lapTracker.bestLap !== null &&
        this.lapTracker.bestLap < this.bestLapSaved
      ) {
        this.bestLapSaved = this.lapTracker.bestLap;
        saveRecords({ bestLapSeconds: this.bestLapSaved });
      }
    }
  }

  /** Photo mode: skip the HUD so captures are a clean frame. */
  photoMode = false;

  render(ctx: CanvasRenderingContext2D, travelDistance: number, minutes: number, dt: number): void {
    const { width, height, horizonY } = this.params;
    const palette = paletteAt(minutes, this.theme.keyframes);
    const camZ = scenePosition(travelDistance, this.route);
    const arcade = this.settings.mode === 'arcade';
    // Track rotation triggers (Phase 13.3): arcade fires on the lap
    // crossing (flagged in stepSim, handled here at the top of the frame so
    // the rebuild + re-anchor land before the sim step); screensaver fires
    // every 2 simulated days. Both rotate the effective course only.
    if (this.courseAdvancePending) {
      this.courseAdvancePending = false;
      this.advanceCourse();
    } else if (!arcade && this.settings.trackRotation === 'auto') {
      if (this.lastClockMinutes !== null) {
        let dm = minutes - this.lastClockMinutes;
        if (dm < 0) dm += 1440; // midnight wrap
        if (this.rotationTimer.add(dm)) this.advanceCourse();
      }
      this.lastClockMinutes = minutes;
    } else {
      this.lastClockMinutes = null;
    }
    if (this.courseToastT > 0) {
      this.courseToastT = Math.max(0, this.courseToastT - dt);
    }
    // Nitro flame ramp (visual only; frozen with dt=0 so paused captures
    // stay deterministic). Screensaver never ramps: no bottle exists there.
    const flameTarget = arcade && this.nitro.active ? 1 : 0;
    this.nitro.flame += (flameTarget - this.nitro.flame) * Math.min(1, 6 * dt);
    if (this.nitro.flame < 0.002) this.nitro.flame = 0;
    this.playerPaint.flame = this.nitro.flame;
    this.playerPaint.flameT = this.nitro.t;
    // Pending re-anchor (mode/course switch, QA `?dist=`) runs *before*
    // the sim step: after a course swap the lap tracker must never see a
    // step against the stale route length.
    if (this.lapsResetPending) {
      this.reanchorLaps(travelDistance, this.regridPending);
      this.regridPending = false;
      this.lapsResetPending = false;
    }
    // Fixed-timestep sim (backlog #4): physics integrates at 120 Hz
    // regardless of render rate; the carry lives in the stepper.
    if (dt > 0) {
      const steps = this.stepper.advance(dt);
      for (let i = 0; i < steps; i++) {
        this.stepSim(SIM_STEP, camZ, travelDistance, arcade);
      }
    }
    const camY = PROJECTION.cameraHeight + elevationAt(this.route, camZ);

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
    this.visibleTraffic = bucketFleet(
      this.fleet,
      this.buckets,
      camZ,
      frac,
      n,
      segLen,
      this.route.length,
    );
    resetRects();
    resetMarkingChain();
    // Chase cam: the camera pans partially with the player's lateral offset.
    const camX = arcade ? this.playerState.lateral * this.params.roadHalfWidth * 0.8 : 0;
    // Refresh the reused paint contexts (no per-frame allocation).
    const tp = this.trafficPaint;
    tp.route = this.route;
    tp.darkness = palette.lampGlow;
    tp.camX = camX;
    tp.camZ = camZ;
    tp.camY = camY;
    tp.fog = this.fogLadder;
    const pp = this.playerPaint;
    pp.camZ = camZ;
    pp.camY = camY;
    pp.camX = camX;
    pp.darkness = palette.lampGlow;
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
      paintTrafficBucket(ctx, tp, this.buckets[k], k);
      if (arcade && k === kPlayer) drawPlayerCar(ctx, pp);
    }
    if (arcade && kPlayer >= n) drawPlayerCar(ctx, pp);
    trimRects(this.lastVehiclePositions);

    // Rain streaks over the whole scene, under the HUD.
    if (weather === 'rain' && this.rain) {
      if (dt > 0) updateRainField(this.rain, dt, width, height);
      paintRain(ctx, this.rain);
    }

    // Arcade HUD: last on top of everything (gauges, map, lap strip).
    // Photo mode skips it for a clean capture frame.
    if (arcade && this.hud && !this.photoMode) {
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
      const course = courseById(this.effectiveCourseId());
      s.courseName = course.name;
      s.toast =
        this.courseToastT > 0
          ? `NOW ENTERING ${course.name.toUpperCase()}`
          : null;
      s.nitro = this.nitro.charge;
      s.boosting = this.nitro.active;
      const race = racePosition(travelDistance + PLAYER_Z, this.rivals);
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
    this.hudState.courseId = this.effectiveCourseId();
    this.hudState.routeLength = this.route.length;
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