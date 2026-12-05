import { describe, expect, it } from 'vitest';
import { GLYPH_H, GLYPH_TABLE, GLYPH_W, hasGlyph, textWidth } from '../src/world/font';
import { EGG_BILLBOARDS, GENERIC_BILLBOARDS } from '../src/world/billboardContent';
import { BILLBOARD_VARIANT_COUNT, createFeatures } from '../src/world/features';
import { createRng } from '../src/world/seededRandom';
import { createRoute } from '../src/world/route';
import { ROAD, ROAD_PROFILES } from '../src/config';
import { sanitizeSettings } from '../src/settings';

const route = createRoute({
  seed: 1992,
  segmentCount: ROAD.segmentCount,
  segmentLength: ROAD.segmentLength,
  dashPeriod: ROAD.dashPeriod,
  maxCurve: ROAD_PROFILES['gentle-winding'].maxCurve,
  hillAmps: ROAD_PROFILES['gentle-winding'].hillAmps,
});

describe('bitmap font', () => {
  it('covers every character used by billboard content', () => {
    for (const [a, b] of [...GENERIC_BILLBOARDS, ...EGG_BILLBOARDS]) {
      for (const ch of `${a}${b}`) {
        expect(hasGlyph(ch), `missing glyph ${ch}`).toBe(true);
      }
    }
  });

  it('glyphs have the documented 3×5 shape', () => {
    for (const [ch, rows] of Object.entries(GLYPH_TABLE)) {
      expect(rows.length, `glyph ${ch} rows`).toBe(GLYPH_H);
      for (const row of rows) expect(row.length).toBe(GLYPH_W);
    }
  });

  it('measures text width including spacing', () => {
    expect(textWidth('')).toBe(0);
    expect(textWidth('A')).toBe(3);
    expect(textWidth('AB')).toBe(7);
    expect(textWidth('ABC')).toBe(11);
  });
});

describe('scenery features', () => {
  const cfg = { postSpacing: 20, postSkipChance: 0.15, lampSpacingMin: 90, lampSpacingMax: 150 };

  it('is deterministic for a given scenery seed', () => {
    const a = createFeatures(createRng(1), route, cfg, 77);
    const b = createFeatures(createRng(1), route, cfg, 77);
    expect(a).toEqual(b);
  });

  it('changes with the scenery seed but keeps posts/lamps stable per features rng', () => {
    const a = createFeatures(createRng(1), route, cfg, 77);
    const b = createFeatures(createRng(1), route, cfg, 78);
    expect(a).not.toEqual(b);
    const kinds = (list: typeof a) =>
      list.flat().filter((f) => f.kind === 'post' || f.kind === 'lamp').length;
    expect(kinds(a)).toBe(kinds(b));
  });

  it('places trees and billboards within bounds', () => {
    const feats = createFeatures(createRng(1), route, cfg, 77);
    let trees = 0;
    let boards = 0;
    for (const seg of feats) {
      for (const f of seg) {
        if (f.kind === 'tree') {
          trees++;
          expect(f.variant).toBeGreaterThanOrEqual(0);
          expect(f.variant).toBeLessThanOrEqual(2);
          expect(f.offset).toBeGreaterThanOrEqual(1.8);
          expect(f.offset).toBeLessThanOrEqual(3.4);
        }
        if (f.kind === 'billboard') {
          boards++;
          expect(f.variant).toBeGreaterThanOrEqual(0);
          expect(f.variant).toBeLessThan(BILLBOARD_VARIANT_COUNT);
        }
        expect(Math.abs(f.offset)).toBeGreaterThan(1);
      }
    }
    expect(trees).toBeGreaterThan(20);
    expect(boards).toBeGreaterThanOrEqual(2);
    expect(boards).toBeLessThanOrEqual(12);
  });
});

describe('curvy road profile', () => {
  const curvy = ROAD_PROFILES.curvy;

  it('stays within amplitude bounds and below camera height', () => {
    const r = createRoute({
      seed: 1992,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: curvy.maxCurve,
      hillAmps: curvy.hillAmps,
    });
    const bound = curvy.hillAmps[0] + curvy.hillAmps[1] + curvy.hillAmps[2];
    expect(bound).toBeLessThan(1200); // camera height
    for (let i = 0; i < r.segmentCount; i++) {
      expect(Math.abs(r.elevations[i])).toBeLessThanOrEqual(bound + 1e-9);
      expect(Math.abs(r.curves[i])).toBeLessThanOrEqual(curvy.maxCurve + 1e-9);
      if (i > 0) expect(Math.abs(r.curves[i] - r.curves[i - 1])).toBeLessThan(0.4);
    }
  });

  it('joins the loop seam at zero curvature', () => {
    const r = createRoute({
      seed: 1992,
      segmentCount: ROAD.segmentCount,
      segmentLength: ROAD.segmentLength,
      dashPeriod: ROAD.dashPeriod,
      maxCurve: curvy.maxCurve,
      hillAmps: curvy.hillAmps,
    });
    expect(Math.abs(r.curves[0])).toBeLessThan(1e-9);
    expect(Math.abs(r.curves[r.segmentCount - 1])).toBeLessThan(0.01);
  });
});

describe('settings with curvy profile', () => {
  it('accepts and sanitises the new road option', () => {
    const s = sanitizeSettings({ roadProfile: 'curvy' });
    expect(s.roadProfile).toBe('curvy');
    const bad = sanitizeSettings({ roadProfile: 'formula-1' });
    expect(bad.roadProfile).toBe('gentle-winding');
  });
});