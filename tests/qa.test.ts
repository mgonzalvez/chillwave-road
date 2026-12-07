/**
 * QA URL-hook parsing unit tests (polish item #5): every hook validates and
 * falls back to the default when malformed, and `dist` is null when absent
 * (Number(null) === 0 must not read as "jump to 0").
 */
import { describe, expect, it } from 'vitest';
import { parseQa } from '../src/controls/qa';

describe('parseQa', () => {
  it('returns empty overrides when no hooks are present', () => {
    const qa = parseQa(new URLSearchParams(''));
    expect(qa.settings).toEqual({});
    expect(qa.dist).toBe(null);
    expect(qa.paused).toBe(false);
    expect(qa.debug).toBe(false);
  });

  it('parses every settings hook', () => {
    const qa = parseQa(
      new URLSearchParams(
        'time=19:30&clock=fixed&daylen=6&mode=arcade&course=neon-grid&weather=fog&rot=off&theme=neon&cam=heli',
      ),
    );
    expect(qa.settings).toMatchObject({
      timeMinutes: 19 * 60 + 30,
      clockMode: 'fixed',
      dayLengthMinutes: 6,
      mode: 'arcade',
      course: 'neon-grid',
      weather: 'fog',
      trackRotation: 'off',
      theme: 'neon',
      camera: 'heli',
    });
  });

  it('rejects invalid hook values', () => {
    const bad = parseQa(
      new URLSearchParams('time=nope&clock=sideways&daylen=-1&mode=turbo&course=nope&weather=nope&rot=nope&theme=nope&cam=nope'),
    );
    expect(bad.settings).toEqual({});
  });

  it('parses dist / paused / debug', () => {
    const qa = parseQa(new URLSearchParams('dist=1234&paused=1&debug=1'));
    expect(qa.dist).toBe(1234);
    expect(qa.paused).toBe(true);
    expect(qa.debug).toBe(true);
  });

  it('dist is null when absent or negative', () => {
    expect(parseQa(new URLSearchParams('')).dist).toBe(null);
    expect(parseQa(new URLSearchParams('dist=-5')).dist).toBe(null);
    expect(parseQa(new URLSearchParams('dist=abc')).dist).toBe(null);
  });
});