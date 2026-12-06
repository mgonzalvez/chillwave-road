import { describe, expect, it } from 'vitest';
import { GLYPH_H, GLYPH_TABLE, GLYPH_W, hasGlyph, textWidth } from '../src/world/font';
import { EGG_BILLBOARDS, GENERIC_BILLBOARDS } from '../src/world/billboardContent';
import { BILLBOARD_VARIANT_COUNT, createFeatures } from '../src/world/features';
import { createRng } from '../src/world/seededRandom';
import { COURSE_IDS, buildCourse, courseById } from '../src/world/courses';
import { sanitizeSettings } from '../src/settings';

const route = buildCourse('sunset-sprint').route;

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

describe('course curvature', () => {
  it('stays within amplitude bounds and below camera height', () => {
    const course = courseById('hairpin-hollow');
    const r = buildCourse('hairpin-hollow').route;
    const bound = course.hillAmps[0] + course.hillAmps[1] + course.hillAmps[2];
    expect(bound).toBeLessThan(1200); // camera height
    for (let i = 0; i < r.segmentCount; i++) {
      expect(Math.abs(r.elevations[i])).toBeLessThanOrEqual(bound + 1e-9);
      expect(Math.abs(r.curves[i])).toBeLessThanOrEqual(course.maxCurve + 1e-9);
            // Switchback courses turn in sharply by design; the bound is
      // "continuous, not a step" (measured peak: hairpin 1.36, others <0.8).
      if (i > 0) expect(Math.abs(r.curves[i] - r.curves[i - 1])).toBeLessThan(2.0);
    }
  });

  it('is seam-continuous: the wrap step is no sharper than an interior one', () => {
    // Curves come from a closed loop, so there is no seam to pin to zero —
    // the wrap step must simply be as smooth as any interior step.
    for (const id of COURSE_IDS) {
      const r = buildCourse(id).route;
      const wrap = Math.abs(r.curves[0] - r.curves[r.segmentCount - 1]);
      let maxInterior = 0;
      for (let i = 1; i < r.segmentCount; i++) {
        maxInterior = Math.max(maxInterior, Math.abs(r.curves[i] - r.curves[i - 1]));
      }
      expect(wrap).toBeLessThanOrEqual(maxInterior + 1e-9);
    }
  });
});

describe('settings with courses', () => {
  it('accepts and sanitises the course option', () => {
    const s = sanitizeSettings({ course: 'neon-grid' });
    expect(s.course).toBe('neon-grid');
    const bad = sanitizeSettings({ course: 'formula-1' });
    expect(bad.course).toBe('sunset-sprint');
  });
});
