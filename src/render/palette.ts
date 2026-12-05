/**
 * Color palettes. Phase 1 ships a single day palette with the same shape the
 * day/night keyframe system will use in Phase 4, so the renderer never needs
 * to change when time-of-day arrives.
 */

export interface Palette {
  sky: string;
  groundA: string;
  groundB: string;
  road: string;
  shoulder: string;
  rumbleA: string;
  rumbleB: string;
  laneLine: string;
  centerLine: string;
  hill: string;
  farCity: string;
  midFacades: readonly string[];
  midWindow: string;
  midRoof: string;
}

/** Midday palette — saturated but soft, SNES-era inspired. */
export function dayPalette(): Palette {
  return {
    sky: '#79b7d6',
    groundA: '#5e9c59',
    groundB: '#579352',
    road: '#4c4c58',
    shoulder: '#8f8676',
    rumbleA: '#b0524e',
    rumbleB: '#d8d3c8',
    laneLine: '#e9e7da',
    centerLine: '#d9b23a',
    hill: '#6f9c85',
    farCity: '#5b7d94',
    midFacades: ['#6b7f96', '#7d8ea3', '#5d7186', '#8a99ac'],
    midWindow: '#3c4a5c',
    midRoof: '#4a5a6e',
  };
}