/**
 * User-facing settings model (spec §10). Pure data + validation; no DOM and
 * no storage access here (see controls/storage.ts).
 */

import type { ClockMode } from './sim/clock';
import type { DetailLevel } from './config';
import { COURSE_IDS, type CourseId } from './world/courses';
import { DEFAULT_CAR_COLOR, DEFAULT_PLATE, PLAYER_COLORS, PLATE_MAX } from './render/vehicles';
import type { TrackRotation } from './world/trackRotation';
import { THEME_IDS, type ThemeId } from './render/themes';

export interface Settings {
  speedMultiplier: number;
  dayLengthMinutes: number;
  clockMode: ClockMode;
  /** Minutes since midnight; also the simulated start time. */
  timeMinutes: number;
  course: CourseId;
  detail: DetailLevel;
  targetFps: 30 | 60;
  stars: boolean;
  clouds: boolean;
  cityLights: boolean;
  crt: boolean;
  /** Procedural engine hum (off by default; arcade only). */
  engineAudio: boolean;
  /** Ambient traffic density (0–8 vehicles). */
  trafficDensity: number;
  /** Screensaver keeps the locked v2 view; arcade adds the player car. */
  mode: 'screensaver' | 'arcade';
  /** Manual driving (arrows) in arcade mode; autopilot otherwise. */
  manualDrive: boolean;
  /** Weather overlay (clear / fog / rain); default clear keeps v2 pixels. */
  weather: 'clear' | 'fog' | 'rain';
  /** Arcade HUD toggles (arcade mode only; hidden in screensaver). */
  hudSpeedo: boolean;
  hudTacho: boolean;
  hudMap: boolean;
  /** Track rotation: 'auto' advances the course (arcade: per lap,
   *  screensaver: every 2 simulated days); session-local, the selected
   *  course is never rewritten. */
  trackRotation: TrackRotation;
  /** Color theme (keyframe set + HUD accent). Default = chillwave. */
  theme: ThemeId;
  /** Chase cam, raised heli view, trackside broadcast, or overhead drone. */
  camera: 'chase' | 'heli' | 'trackside' | 'drone';
  /** Player body colour (arcade car). */
  carColor: string;
  /** Joke plate text: A–Z 0–9 + space, max PLATE_MAX chars. */
  plateText: string;
  /** User opt-in to full animation when the OS prefers reduced motion. */
  motionAllowed: boolean;
}

export const DAY_LENGTHS = [3, 6, 12, 24, 60] as const;

export const DEFAULT_SETTINGS: Settings = {
  speedMultiplier: 1,
  dayLengthMinutes: 12,
  clockMode: 'simulated',
  timeMinutes: 8 * 60,
  course: 'sunset-sprint',
  detail: 'high',
  targetFps: 60,
  stars: true,
  clouds: true,
  cityLights: true,
  crt: false,
  engineAudio: false,
  trafficDensity: 10,
  mode: 'screensaver',
  manualDrive: false,
  weather: 'clear',
  hudSpeedo: true,
  hudTacho: true,
  hudMap: true,
  trackRotation: 'auto',
  theme: 'chillwave',
  camera: 'chase',
  carColor: DEFAULT_CAR_COLOR,
  plateText: DEFAULT_PLATE,
  motionAllowed: false,
};

type Checker<T> = (v: unknown) => v is T;

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === 'boolean';
const oneOf = <T extends string | number>(values: readonly T[]): Checker<T> =>
  (v): v is T => typeof v === 'string' || typeof v === 'number' ? (values as readonly unknown[]).includes(v) : false;

/** Plate text: uppercase, [A-Z0-9 ] only, capped at PLATE_MAX, never empty. */
export function sanitizePlate(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_PLATE;
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim().slice(0, PLATE_MAX);
  return cleaned.length > 0 ? cleaned : DEFAULT_PLATE;
}

/**
 * Validate an unknown (e.g. localStorage JSON) value field-by-field. Any
 * invalid or missing field falls back to its default, so a corrupt or
 * partially-written store can never brick the app (spec §10).
 */
export function sanitizeSettings(raw: unknown): Settings {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== 'object' || raw === null) return { ...d };
  const r = raw as Record<string, unknown>;

  const num = (key: keyof Settings, lo: number, hi: number, fallback: number): number =>
    isNumber(r[key]) && (r[key] as number) >= lo && (r[key] as number) <= hi
      ? (r[key] as number)
      : fallback;
  const bool = (key: keyof Settings, fallback: boolean): boolean =>
    isBool(r[key]) ? (r[key] as boolean) : fallback;
  const enumOf = <T extends string>(key: keyof Settings, values: readonly T[], fallback: T): T =>
    oneOf(values)(r[key]) ? (r[key] as T) : fallback;

  return {
    speedMultiplier: num('speedMultiplier', 0.25, 2, d.speedMultiplier),
    dayLengthMinutes: num('dayLengthMinutes', 1, 1440, d.dayLengthMinutes),
    clockMode: enumOf('clockMode', ['simulated', 'fixed', 'system'] as const, d.clockMode),
    timeMinutes: num('timeMinutes', 0, 1439.9, d.timeMinutes),
    course: enumOf('course', COURSE_IDS, d.course),
    detail: enumOf('detail', ['low', 'medium', 'high'] as const, d.detail),
    targetFps: oneOf([30, 60] as const)(r['targetFps']) ? (r['targetFps'] as 30 | 60) : d.targetFps,
    stars: bool('stars', d.stars),
    clouds: bool('clouds', d.clouds),
    cityLights: bool('cityLights', d.cityLights),
    crt: bool('crt', d.crt),
    engineAudio: bool('engineAudio', d.engineAudio),
    trafficDensity: num('trafficDensity', 0, 12, d.trafficDensity),
    mode: enumOf('mode', ['screensaver', 'arcade'] as const, d.mode),
    manualDrive: bool('manualDrive', d.manualDrive),
    weather: enumOf('weather', ['clear', 'fog', 'rain'] as const, d.weather),
    hudSpeedo: bool('hudSpeedo', d.hudSpeedo),
    hudTacho: bool('hudTacho', d.hudTacho),
    hudMap: bool('hudMap', d.hudMap),
    trackRotation: enumOf('trackRotation', ['off', 'auto'] as const, d.trackRotation),
    theme: enumOf('theme', THEME_IDS as readonly ThemeId[], d.theme),
    camera: enumOf('camera', ['chase', 'heli', 'trackside', 'drone'] as const, d.camera),
    carColor: oneOf(PLAYER_COLORS)(r['carColor']) ? r['carColor'] : d.carColor,
    plateText: sanitizePlate(r['plateText']),
    motionAllowed: bool('motionAllowed', d.motionAllowed),
  };
}