/**
 * Roadside feature descriptors. Features are bound to world positions
 * (segment indices), generated once from the seed — never per frame
 * (spec §9: "Do not spawn new positions every frame").
 */

import type { Rng } from './seededRandom';
import type { Route } from './route';

export type FeatureKind = 'post' | 'lamp';

export interface RoadsideFeature {
  kind: FeatureKind;
  side: -1 | 1;
}

export interface FeatureConfig {
  postSpacing: number;
  /** Chance a post pair is skipped, to leave calm empty stretches. */
  postSkipChance: number;
  lampSpacingMin: number;
  lampSpacingMax: number;
}

/** Per-segment feature lists, indexed by segment index. */
export function createFeatures(rng: Rng, route: Route, cfg: FeatureConfig): RoadsideFeature[][] {
  const perSegment: RoadsideFeature[][] = Array.from(
    { length: route.segmentCount },
    () => [],
  );

  // Delineator posts on both sides, with occasional skipped pairs.
  for (let i = 0; i < route.segmentCount; i += cfg.postSpacing) {
    if (rng.next() < cfg.postSkipChance) continue;
    perSegment[i].push({ kind: 'post', side: -1 }, { kind: 'post', side: 1 });
  }

  // Highway lamps, alternating sides, wider spacing.
  let side: -1 | 1 = -1;
  let i = rng.int(40, 90);
  while (i < route.segmentCount) {
    perSegment[i].push({ kind: 'lamp', side });
    side = side === -1 ? 1 : -1;
    i += rng.int(cfg.lampSpacingMin, cfg.lampSpacingMax);
  }

  return perSegment;
}