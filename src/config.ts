/**
 * Central configuration. All tunable proportions live here so the scene can
 * be re-composed without touching render code (spec §5: "All proportions must
 * be editable via configuration constants").
 */

export const DEFAULTS = {
  worldSeed: 1992,
  speedMultiplier: 1,
  dayLengthMinutes: 12,
  targetFPS: 60,
  logicalWidth: 384,
  logicalHeight: 216,
} as const;

/** Camera / projection constants (world units are abstract; ~1 unit ≈ 1 cm). */
export const PROJECTION = {
  /** Vertical field of view in degrees. 90° → cameraDepth = 1. */
  fieldOfView: 90,
  /** Camera height above the road surface, world units. */
  cameraHeight: 1200,
  /** Road half-width (centerline → edge), world units. */
  roadHalfWidth: 1000,
  /** Vanishing point y, as a fraction of logical height (spec §5: ~0.49). */
  horizonFraction: 0.49,
  /** Nearest depth drawn, world units in front of the camera. */
  nearClip: 60,
} as const;

/** Road / route constants. routeLength must be a multiple of dashPeriod
 *  (checked in tests) so markings are continuous across the loop seam. */
export const ROAD = {
  segmentLength: 300,
  segmentCount: 512,
  /** Segments drawn per frame (draw distance ≈ segmentLength × this). */
  drawDistance: 240,
  /** World units per dash (and per gap); full on/off cycle is 2× this. */
  dashPeriod: 2400,
  lanes: 4,
} as const;

/** Terrain generation (spec §6.4: long gentle bends, small rolling hills). */
export const TERRAIN = {
  /** Max curvature per segment; keeps bends long and lazy. */
  maxCurve: 3,
  /** Sinusoid elevation amplitudes (world units), low/mid/high frequency. */
  hillAmps: [320, 140, 50] as [number, number, number],
} as const;

/** Road profile presets (spec §10 + v3 curvy option). */
export const ROAD_PROFILES = {
  straight: { maxCurve: 0.5, hillAmps: [320, 140, 50] as [number, number, number], shiftScale: 40 },
  'gentle-winding': { maxCurve: 3, hillAmps: [320, 140, 50] as [number, number, number], shiftScale: 40 },
  curvy: { maxCurve: 10, hillAmps: [520, 220, 80] as [number, number, number], shiftScale: 6 },
} as const;
export type RoadProfile = keyof typeof ROAD_PROFILES;

/** Visual detail presets (spec §10: low / medium / high). */
export const DETAIL_PRESETS = {
  low: { drawDistance: 120, stars: 50, clouds: 4, haze: false },
  medium: { drawDistance: 180, stars: 80, clouds: 6, haze: true },
  high: { drawDistance: 240, stars: 110, clouds: 7, haze: true },
} as const;
export type DetailLevel = keyof typeof DETAIL_PRESETS;

/** Roadside feature placement (spec §9: intentional rhythm, calm stretches). */
export const FEATURES = {
  postSpacing: 20,
  postSkipChance: 0.15,
  lampSpacingMin: 90,
  lampSpacingMax: 150,
  /** Lateral offsets as fractions of road half-width. */
  postOffset: 1.35,
  lampOffset: 1.55,
  /** World heights of the sprites. */
  postWorldHeight: 350,
  lampWorldHeight: 950,
} as const;

/** Speed constants. Default is a calm cruise; the slider only scales this. */
export const SPEED = {
  baseUnitsPerSecond: 5000,
  minMultiplier: 0.25,
  maxMultiplier: 2,
} as const;

/** Maximum simulated step after a stall/background tab (seconds). */
export const MAX_DELTA_SECONDS = 0.05;

/**
 * Arcade HUD constants (v3 Phase 10). Speedometer full scale and fake
 * gearbox; kphPerUnit maps world speed so the manual top speed
 * (cruise × MANUAL_TOP_MULTIPLIER = 1.25, see sim/carPhysics.ts) reads a
 * plausible 240 km/h at full deflection.
 */
export const HUD = {
  maxKph: 240,
  gears: 6,
  kphPerUnit: 240 / (SPEED.baseUnitsPerSecond * 1.25),
} as const;