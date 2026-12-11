import type { LngLat } from "../types.ts";

export const EARTH_RADIUS_KM = 6371.0088;
const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

type Vec3 = [number, number, number];

function toVec(p: LngLat): Vec3 {
  const lng = p[0] * D2R;
  const lat = p[1] * D2R;
  const c = Math.cos(lat);
  return [c * Math.cos(lng), c * Math.sin(lng), Math.sin(lat)];
}

function fromVec(v: Vec3): LngLat {
  const [x, y, z] = v;
  return [Math.atan2(y, x) * R2D, Math.atan2(z, Math.hypot(x, y)) * R2D];
}

/** Central angle between two points, in radians. */
export function angularDistance(a: LngLat, b: LngLat): number {
  const dLat = (b[1] - a[1]) * D2R;
  const dLng = (b[0] - a[0]) * D2R;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * D2R) * Math.cos(b[1] * D2R) * Math.sin(dLng / 2) ** 2;
  return 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function haversineKm(a: LngLat, b: LngLat): number {
  return angularDistance(a, b) * EARTH_RADIUS_KM;
}

/** Initial bearing from a to b in degrees clockwise from north. */
export function bearing(a: LngLat, b: LngLat): number {
  const φ1 = a[1] * D2R;
  const φ2 = b[1] * D2R;
  const Δλ = (b[0] - a[0]) * D2R;
  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);
  return (Math.atan2(y, x) * R2D + 360) % 360;
}

/** Spherical linear interpolation along the great circle from a to b. */
export function greatCircleInterpolate(a: LngLat, b: LngLat, t: number): LngLat {
  const d = angularDistance(a, b);
  if (d < 1e-9) return [a[0], a[1]];
  const va = toVec(a);
  const vb = toVec(b);
  const s = Math.sin(d);
  const ka = Math.sin((1 - t) * d) / s;
  const kb = Math.sin(t * d) / s;
  return fromVec([ka * va[0] + kb * vb[0], ka * va[1] + kb * vb[1], ka * va[2] + kb * vb[2]]);
}

/**
 * Densified great-circle path. Longitudes are unwrapped so consecutive points
 * never jump by more than 180°, which keeps lines continuous across the
 * antimeridian (e.g. Tokyo → Houston crosses the date line).
 */
export function greatCircle(a: LngLat, b: LngLat, segments?: number): LngLat[] {
  const km = haversineKm(a, b);
  const n = segments ?? Math.max(8, Math.min(256, Math.ceil(km / 40)));
  const pts: LngLat[] = [];
  for (let i = 0; i <= n; i++) pts.push(greatCircleInterpolate(a, b, i / n));
  return unwrapLngs(pts);
}

/**
 * Gently curved arc that bows off the great circle. Used for illustrative
 * routes (ships, trains without rail data) so they read as "approximate"
 * rather than pretending to be a precise track.
 */
export function bowedArc(a: LngLat, b: LngLat, bow = 0.12, segments?: number): LngLat[] {
  const base = greatCircle(a, b, segments);
  const d = angularDistance(a, b);
  if (d < 1e-6) return base;
  const va = toVec(a);
  const vb = toVec(b);
  // Normal of the great-circle plane: offset direction perpendicular to the path.
  const nrm = normalize(cross(va, vb));
  const n = base.length - 1;
  const out: LngLat[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const p = toVec(base[i]);
    const k = Math.sin(Math.PI * t) * bow * d;
    out.push(fromVec(normalize([p[0] + nrm[0] * k, p[1] + nrm[1] * k, p[2] + nrm[2] * k])));
  }
  return unwrapLngs(out);
}

function cross(a: Vec3, b: Vec3): Vec3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
function normalize(v: Vec3): Vec3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Shift longitudes by multiples of 360 so consecutive points are continuous. */
export function unwrapLngs(pts: LngLat[]): LngLat[] {
  if (pts.length === 0) return pts;
  const out: LngLat[] = [[pts[0][0], pts[0][1]]];
  for (let i = 1; i < pts.length; i++) {
    let lng = pts[i][0];
    const prev = out[i - 1][0];
    while (lng - prev > 180) lng -= 360;
    while (lng - prev < -180) lng += 360;
    out.push([lng, pts[i][1]]);
  }
  return out;
}

/** Returns lng shifted by a multiple of 360 to be nearest to ref. */
export function nearestLng(lng: number, ref: number): number {
  let l = lng;
  while (l - ref > 180) l -= 360;
  while (l - ref < -180) l += 360;
  return l;
}

export function wrapLng(lng: number): number {
  return ((((lng + 180) % 360) + 360) % 360) - 180;
}

/** Cumulative arc lengths (radians) along a polyline. */
export function cumulativeLengths(pts: LngLat[]): number[] {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + angularDistance(pts[i - 1], pts[i]));
  return cum;
}

export function polylineKm(pts: LngLat[]): number {
  const c = cumulativeLengths(pts);
  return c[c.length - 1] * EARTH_RADIUS_KM;
}

export interface AlongResult {
  point: LngLat;
  bearing: number;
  /** Index of the segment the point lies on. */
  index: number;
}

/** Point at fraction f (0..1) of a polyline's length. */
export function pointAlong(pts: LngLat[], cum: number[], f: number): AlongResult {
  const n = pts.length;
  if (n === 1) return { point: pts[0], bearing: 0, index: 0 };
  const total = cum[n - 1];
  const target = Math.max(0, Math.min(1, f)) * total;
  // binary search
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] <= target) lo = mid;
    else hi = mid;
  }
  const segLen = cum[hi] - cum[lo];
  const t = segLen > 0 ? (target - cum[lo]) / segLen : 0;
  const a = pts[lo];
  const b = pts[hi];
  const point: LngLat = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  // heading: look across a slightly wider window for stability on dense road geometry
  const ahead = pts[Math.min(n - 1, hi + 2)];
  const behind = pts[Math.max(0, lo - 1)];
  const br = bearing([behind[0], behind[1]], [ahead[0], ahead[1]]);
  return { point, bearing: br, index: lo };
}

/** Spherical centroid of points (returns [lng, lat]). */
export function centroid(pts: LngLat[]): LngLat {
  let x = 0, y = 0, z = 0;
  for (const p of pts) {
    const v = toVec(p);
    x += v[0]; y += v[1]; z += v[2];
  }
  if (Math.hypot(x, y, z) < 1e-9) return pts[0] ?? [0, 0];
  return fromVec([x, y, z]);
}

/** Largest angular distance (degrees) from c to any point. */
export function maxAngularRadiusDeg(c: LngLat, pts: LngLat[]): number {
  let m = 0;
  for (const p of pts) m = Math.max(m, angularDistance(c, p) * R2D);
  return m;
}

/** Douglas-Peucker in planar lng/lat; keeps road geometries light. */
export function simplify(pts: LngLat[], tolDeg: number): LngLat[] {
  if (pts.length <= 2) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop()!;
    let maxD = 0, idx = -1;
    const [ax, ay] = pts[s];
    const [bx, by] = pts[e];
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy || 1e-12;
    for (let i = s + 1; i < e; i++) {
      const [px, py] = pts[i];
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
      const d = Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tolDeg && idx > 0) {
      keep[idx] = 1;
      stack.push([s, idx], [idx, e]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}
