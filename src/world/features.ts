/**
 * Roadside feature descriptors. Features are bound to world positions
 * (segment indices), generated once from the seed — never per frame
 * (spec §9: "Do not spawn new positions every frame").
 *
 * Posts/lamps use the features RNG (seed+1, unchanged since Phase 2);
 * trees/billboards (v3 scenery) use a separate RNG (seed+5) so adding them
 * never shifts the existing roadside layout.
 */

import { createRng, type Rng } from './seededRandom';
import type { Route } from './route';
import { EGG_BILLBOARDS, EGG_CHANCE, GENERIC_BILLBOARDS } from './billboardContent';

export type FeatureKind = 'post' | 'lamp' | 'tree' | 'billboard';

export interface RoadsideFeature {
  kind: FeatureKind;
  side: -1 | 1;
  /** Sprite variant: tree size 0–2, billboard index into the content list. */
  variant: number;
  /** Lateral offset as a fraction of road half-width. */
  offset: number;
}

export interface FeatureConfig {
  postSpacing: number;
  /** Chance a post pair is skipped, to leave calm empty stretches. */
  postSkipChance: number;
  lampSpacingMin: number;
  lampSpacingMax: number;
}

export const BILLBOARD_VARIANT_COUNT = GENERIC_BILLBOARDS.length + EGG_BILLBOARDS.length;

/** Per-segment feature lists, indexed by segment index. */
export function createFeatures(
  rng: Rng,
  route: Route,
  cfg: FeatureConfig,
  scenerySeed: number,
): RoadsideFeature[][] {
  const perSegment: RoadsideFeature[][] = Array.from(
    { length: route.segmentCount },
    () => [],
  );

  // Delineator posts on both sides, with occasional skipped pairs.
  for (let i = 0; i < route.segmentCount; i += cfg.postSpacing) {
    if (rng.next() < cfg.postSkipChance) continue;
    perSegment[i].push(
      { kind: 'post', side: -1, variant: 0, offset: 1.35 },
      { kind: 'post', side: 1, variant: 0, offset: 1.35 },
    );
  }

  // Highway lamps, alternating sides, wider spacing.
  let side: -1 | 1 = -1;
  let i = rng.int(40, 90);
  while (i < route.segmentCount) {
    perSegment[i].push({ kind: 'lamp', side, variant: 0, offset: 1.55 });
    side = side === -1 ? 1 : -1;
    i += rng.int(cfg.lampSpacingMin, cfg.lampSpacingMax);
  }

  // ---- v3 scenery -------------------------------------------------------
  const scenery = createRng(scenerySeed);

  // Tree clusters and lone trees beyond the shoulders.
  let t = scenery.int(6, 20);
  while (t < route.segmentCount) {
    const treeSide: -1 | 1 = scenery.next() < 0.5 ? -1 : 1;
    const count = scenery.next() < 0.5 ? scenery.int(2, 4) : 1;
    for (let c = 0; c < count; c++) {
      perSegment[t].push({
        kind: 'tree',
        side: treeSide,
        variant: scenery.int(0, 2),
        offset: scenery.range(1.8, 3.4),
      });
    }
    t += scenery.int(8, 24);
  }

  // Billboards (puns + rare easter eggs), alternating-ish sides.
  let b = scenery.int(100, 200);
  while (b < route.segmentCount) {
    const billSide: -1 | 1 = scenery.next() < 0.5 ? -1 : 1;
    const egg = scenery.next() < EGG_CHANCE;
    const pool = egg ? EGG_BILLBOARDS : GENERIC_BILLBOARDS;
    const idx = scenery.int(0, pool.length - 1);
    perSegment[b].push({
      kind: 'billboard',
      side: billSide,
      variant: egg ? GENERIC_BILLBOARDS.length + idx : idx,
      offset: 2.1,
    });
    b += scenery.int(150, 260);
  }

  return perSegment;
}