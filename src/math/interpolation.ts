/** Small math helpers shared across the app. All pure. */

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep easing on [0,1]. */
export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Positive modulo: result is always in [0, m) for m > 0. */
export function wrapMod(v: number, m: number): number {
  return ((v % m) + m) % m;
}