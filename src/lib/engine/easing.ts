export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
export const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
export const easeInOutSine = (t: number) => -(Math.cos(Math.PI * t) - 1) / 2;
export const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
export const easeInOutQuint = (t: number) => (t < 0.5 ? 16 * t ** 5 : 1 - (-2 * t + 2) ** 5 / 2);
/** 0 at the ends, 1 in the middle, flat-topped. */
export const bell = (t: number, edge = 0.4) => smoothstep(0, edge, t) * smoothstep(0, edge, 1 - t);
/** Fade in over `inMs`, out over `outMs`, within a window of length `len`. */
export const fadeWindow = (local: number, len: number, inMs: number, outMs: number) =>
  Math.min(clamp01(local / inMs), clamp01((len - local) / outMs));
