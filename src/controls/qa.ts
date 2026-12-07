/**
 * QA URL-hook parsing (pure, unit-tested — polish item #5). The app applies
 * the returned overrides on top of the persisted settings; nothing here
 * touches the DOM, so every hook is testable without a browser.
 *
 * Hooks: ?time= ?clock= ?daylen= ?mode= ?course= ?weather= ?rot= ?theme=
 * ?cam= (settings overrides) plus ?dist= (sim jump), ?paused=1 (frozen
 * sim — the only valid identity-gate baseline) and ?debug=1 (overlay).
 */

import { type Settings } from '../settings';
import { COURSE_IDS, type CourseId } from '../world/courses';
import { THEME_IDS } from '../render/themes';

export interface QaOverrides {
  /** Validated settings overrides; empty object when no hook is present. */
  settings: Partial<Settings>;
  /** `?dist=` jump; null when absent/invalid. */
  dist: number | null;
  paused: boolean;
  debug: boolean;
}

export function parseQa(query: URLSearchParams): QaOverrides {
  const settings: Partial<Settings> = {};

  const time = query.get('time');
  if (time) {
    const [h, m] = time.split(':').map(Number);
    if (Number.isFinite(h) && Number.isFinite(m)) settings.timeMinutes = h * 60 + m;
  }
  const clockMode = query.get('clock');
  if (clockMode === 'simulated' || clockMode === 'fixed' || clockMode === 'system') {
    settings.clockMode = clockMode;
  }
  const daylen = Number(query.get('daylen'));
  if (Number.isFinite(daylen) && daylen > 0) settings.dayLengthMinutes = daylen;
  // QA hook: force the drive mode without touching persisted settings.
  const mode = query.get('mode');
  if (mode === 'screensaver' || mode === 'arcade') settings.mode = mode;
  const course = query.get('course');
  if (course && COURSE_IDS.includes(course as CourseId)) {
    settings.course = course as CourseId;
  }
  const weather = query.get('weather');
  if (weather === 'clear' || weather === 'fog' || weather === 'rain') {
    settings.weather = weather;
  }
  // QA hook: force track rotation (off for gates that must not advance it).
  const rot = query.get('rot');
  if (rot === 'off' || rot === 'auto') settings.trackRotation = rot;
  const theme = query.get('theme');
  if (theme && THEME_IDS.includes(theme)) settings.theme = theme as Settings['theme'];
  const cam = query.get('cam');
  if (cam === 'chase' || cam === 'heli' || cam === 'trackside' || cam === 'drone') {
    settings.camera = cam;
  }

  const distRaw = query.get('dist');
  const dist =
    distRaw !== null && Number.isFinite(Number(distRaw)) && Number(distRaw) >= 0
      ? Number(distRaw)
      : null;

  return { settings, dist, paused: query.has('paused'), debug: query.has('debug') };
}