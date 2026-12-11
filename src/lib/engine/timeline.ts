/**
 * Deterministic animation timeline.
 *
 * buildTimeline() turns journeys + settings + a viewport into a list of timed
 * segments. frameAt(timeline, t) is a pure function of time that returns the
 * camera, route progress, vehicle position and overlays for that instant.
 * Nothing here reads the clock or uses randomness, so the in-app preview and
 * the frame-by-frame video export produce identical frames.
 */
import type { AnimationSettings, Journey, LngLat, RouteSource, StopKind, TransportMode } from "../types.ts";
import { TRANSPORT, localRoute } from "../transport.ts";
import {
  angularDistance,
  wrapLng,
  cumulativeLengths,
  greatCircleInterpolate,
  haversineKm,
  maxAngularRadiusDeg,
  pointAlong,
} from "../geo/sphere.ts";
import { flagEmoji } from "../geo/countries.ts";
import { isVisited, type TravelStats } from "../stats.ts";
import {
  bell,
  clamp01,
  easeInOutCubic,
  easeInOutSine,
  easeOutCubic,
  fadeWindow,
  lerp,
  smoothstep,
} from "./easing.ts";

export interface Viewport {
  width: number;
  height: number;
}

export interface Camera {
  center: LngLat;
  zoom: number;
  bearing: number;
  pitch: number;
}

export interface PStop {
  index: number;
  tripIndex: number;
  id: string;
  name: string;
  country: string;
  countryCode: string;
  flag: string;
  lngLat: LngLat;
  kind: StopKind;
  visited: boolean;
  date?: string;
  /** Photos shown in the stop card, in order; the first is the cover. */
  photos: string[];
  notes?: string;
  showMemory: boolean;
  revealAt: number;
}

export interface PLeg {
  index: number;
  tripIndex: number;
  id: string;
  mode: TransportMode;
  label: string;
  coords: LngLat[];
  cum: number[];
  source: RouteSource;
  km: number;
  durationSec?: number;
  from: PStop;
  to: PStop;
  t0: number;
  t1: number;
}

export interface PTrip {
  title: string;
  dateLabel?: string;
  firstStop: number;
  lastStop: number;
}

type SegBase = { t0: number; t1: number };
export type Segment =
  | (SegBase & { kind: "intro"; cam: Camera })
  | (SegBase & { kind: "approach"; from: Camera; to: Camera })
  | (SegBase & { kind: "dwell"; cam: Camera; stop: PStop; memory: boolean })
  | (SegBase & { kind: "travel"; leg: PLeg; from: Camera; to: Camera })
  | (SegBase & { kind: "transition"; from: Camera; to: Camera; trip: number })
  | (SegBase & { kind: "finale"; from: Camera; to: Camera })
  | (SegBase & { kind: "montage"; photos: string[] })
  | (SegBase & { kind: "stats" })
  | (SegBase & { kind: "outro" });

export type ProgramMode = "journey" | "recap";

export interface Timeline {
  mode: ProgramMode;
  title: string;
  subtitle: string;
  settings: AnimationSettings;
  viewport: Viewport;
  duration: number;
  segments: Segment[];
  trips: PTrip[];
  stops: PStop[];
  legs: PLeg[];
  overview: Camera;
  stats: TravelStats | null;
  outroText: string;
  outroSub: string;
}

export interface BuildOptions {
  mode?: ProgramMode;
  title?: string;
  subtitle?: string;
  stats?: TravelStats | null;
  outroText?: string;
  outroSub?: string;
}

// ---------------------------------------------------------------- camera math

function zoomLevels(vp: Viewport, s: AnimationSettings) {
  const vmin = Math.max(200, Math.min(vp.width, vp.height));
  const base = Math.log2(vmin / 512);
  return {
    globe: base + 1.25,
    stop: base + (s.camera === "dynamic" ? 3.9 : 3.3),
    vmin,
  };
}

/** Zoom at which an arc of `deg` degrees spans ~55% of the short viewport side. */
function spanZoom(vmin: number, deg: number): number {
  return Math.log2((0.55 * vmin * 360) / (512 * Math.max(deg, 0.02)));
}

function camLerp(a: Camera, b: Camera, t: number, zt = t): Camera {
  return {
    center: greatCircleInterpolate(a.center, b.center, t),
    zoom: lerp(a.zoom, b.zoom, zt),
    bearing: lerp(a.bearing, b.bearing, t),
    pitch: lerp(a.pitch, b.pitch, t),
  };
}

/**
 * Overview camera. The 3D centroid degenerates for round-the-world routes
 * (it drifts toward a pole), so we center on the middle of the smallest
 * longitude arc that covers every stop and the middle of the latitude span.
 */
function overviewCenter(points: LngLat[]): LngLat {
  if (points.length === 1) return points[0];
  const lngs = points.map((p) => wrapLng(p[0])).sort((a, b) => a - b);
  let gap = -1, gapEnd = 0;
  for (let i = 0; i < lngs.length; i++) {
    const a = lngs[i];
    const b = i + 1 < lngs.length ? lngs[i + 1] : lngs[0] + 360;
    if (b - a > gap) { gap = b - a; gapEnd = b; }
  }
  const span = 360 - gap;
  const lng = wrapLng(gapEnd + span / 2);
  const lats = points.map((p) => p[1]);
  const lat = Math.max(-40, Math.min(50, (Math.min(...lats) + Math.max(...lats)) / 2));
  return [lng, lat];
}

function fitCamera(points: LngLat[], vp: Viewport, s: AnimationSettings): Camera {
  const z = zoomLevels(vp, s);
  if (points.length === 0) return { center: [0, 20], zoom: z.globe, bearing: 0, pitch: 0 };
  const c = overviewCenter(points);
  const r = maxAngularRadiusDeg(c, points);
  const zoom = Math.max(z.globe, Math.min(z.stop, spanZoom(z.vmin, r * 2 * 1.3)));
  return { center: c, zoom, bearing: 0, pitch: 0 };
}

const legEase: Record<TransportMode, (t: number) => number> = {
  plane: easeInOutCubic,
  ship: easeInOutSine,
  car: easeInOutSine,
  bus: easeInOutSine,
  train: easeInOutSine,
  bike: easeInOutSine,
  walk: (t) => t,
  custom: easeInOutSine,
};

// ------------------------------------------------------------------- durations

/** How many of a stop's photos the animation cycles through. */
export const MAX_VIDEO_PHOTOS = 4;

const MS = {
  intro: 3400,
  approach: 3000,
  dwellFirst: 1900,
  dwellStay: 2000,
  dwellMemory: 1600,
  dwellLayover: 800,
  transition: 3000,
  finale: 2800,
  montagePerPhoto: 1100,
  extraPhoto: 1300,
  stats: 6200,
  outro: 3400,
  tail: 600,
};

/** Built-in travel time: longer trips take longer, flattening out for very long ones. */
export function autoTravelMs(km: number, mode: TransportMode): number {
  return Math.min(8200, 1500 + 1150 * Math.log2(1 + km / 200)) * TRANSPORT[mode].pace;
}

/** Travel time at 1× speed: the leg's own duration, else the setting for its mode, else automatic. */
export function legTravelMs(leg: { km: number; mode: TransportMode; durationSec?: number }, settings: Pick<AnimationSettings, "travelTime">): number {
  const sec = leg.durationSec ?? settings.travelTime?.[leg.mode];
  return sec != null ? sec * 1000 : autoTravelMs(leg.km, leg.mode);
}

export function formatDate(iso?: string): string | undefined {
  if (!iso) return undefined;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return undefined;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// --------------------------------------------------------------------- builder

export function buildTimeline(
  journeys: Journey[],
  settings: AnimationSettings,
  viewport: Viewport,
  opts: BuildOptions = {},
): Timeline {
  const speed = Math.max(0.25, Math.min(4, settings.speed || 1));
  const d = (ms: number) => ms / speed;
  const z = zoomLevels(viewport, settings);
  const dynamic = settings.camera === "dynamic";
  const isStatic = settings.camera === "static";

  const stops: PStop[] = [];
  const legs: PLeg[] = [];
  const trips: PTrip[] = [];

  // Flatten journeys into program stops/legs.
  journeys.forEach((j, ti) => {
    const first = stops.length;
    const local: PStop[] = j.stops.map((s, i) => ({
      index: first + i,
      tripIndex: ti,
      id: s.id,
      name: s.place.name,
      country: s.place.country,
      countryCode: s.place.countryCode,
      flag: flagEmoji(s.place.countryCode),
      lngLat: [s.place.lng, s.place.lat] as LngLat,
      kind: s.kind,
      visited: isVisited(s),
      date: s.arrival ?? s.departure,
      photos: (s.photos ?? []).slice(0, MAX_VIDEO_PHOTOS),
      notes: s.notes,
      showMemory: s.showMemory !== false && !!(s.photos?.length || s.notes),
      revealAt: 0,
    }));
    stops.push(...local);
    for (let i = 0; i < local.length - 1; i++) {
      const legDef = j.legs[i];
      const mode = legDef?.mode ?? "plane";
      const a = local[i], b = local[i + 1];
      const route = legDef?.route ?? localRoute(mode, a.lngLat, b.lngLat);
      const coords = route.coords.length >= 2 ? route.coords : [a.lngLat, b.lngLat];
      legs.push({
        index: legs.length,
        tripIndex: ti,
        id: legDef?.id ?? `${a.id}-${b.id}`,
        mode,
        label: mode === "custom" && legDef?.customLabel ? legDef.customLabel : TRANSPORT[mode].label,
        coords,
        cum: cumulativeLengths(coords),
        source: route.source,
        km: route.distanceKm || haversineKm(a.lngLat, b.lngLat),
        durationSec: legDef?.durationSec,
        from: a,
        to: b,
        t0: 0,
        t1: 0,
      });
    }
    const dates = j.stops.map((s) => s.arrival ?? s.departure).filter(Boolean) as string[];
    trips.push({
      title: j.title,
      dateLabel: dates.length ? formatDate(dates.sort()[0]) : String(j.year),
      firstStop: first,
      lastStop: stops.length - 1,
    });
  });

  const overview = fitCamera(stops.map((s) => s.lngLat), viewport, settings);
  const stopCam = (s: PStop): Camera =>
    isStatic
      ? overview
      : { center: s.lngLat, zoom: z.stop, bearing: 0, pitch: dynamic ? settings.pitch : settings.pitch * 0.6 };

  const segments: Segment[] = [];
  let t = 0;
  type SegInput = Segment extends infer S ? (S extends Segment ? Omit<S, "t0" | "t1"> : never) : never;
  const push = (seg: SegInput, len: number): Segment => {
    const full = { ...seg, t0: t, t1: t + len } as Segment;
    segments.push(full);
    t += len;
    return full;
  };

  const first = stops[0];
  const startCam: Camera = first
    ? {
        center: [first.lngLat[0] + 55, Math.max(-35, Math.min(35, first.lngLat[1] * 0.5 + 8))],
        zoom: z.globe - 0.15,
        bearing: 0,
        pitch: 0,
      }
    : { center: [0, 15], zoom: z.globe, bearing: 0, pitch: 0 };

  if (settings.intro) push({ kind: "intro", cam: startCam }, d(MS.intro));

  const legByFrom = new Map<number, PLeg>();
  for (const l of legs) legByFrom.set(l.from.index, l);

  let cam: Camera = isStatic ? overview : startCam;
  for (let ti = 0; ti < trips.length; ti++) {
    const trip = trips[ti];
    if (trip.firstStop > trip.lastStop) continue;
    const s0 = stops[trip.firstStop];
    const target = stopCam(s0);
    if (ti === 0) push({ kind: "approach", from: cam, to: target }, d(MS.approach));
    else push({ kind: "transition", from: cam, to: target, trip: ti }, d(MS.transition));
    s0.revealAt = t - d(500);
    cam = target;

    for (let si = trip.firstStop; si <= trip.lastStop; si++) {
      const s = stops[si];
      const isFirst = si === trip.firstStop;
      const memory = settings.showMemories && s.showMemory;
      const base = settings.stopTime != null ? settings.stopTime * 1000 : null;
      let dwell = base != null
        ? (s.kind === "layover" ? base * 0.4 : base)
        : isFirst ? MS.dwellFirst : s.kind === "layover" ? MS.dwellLayover : MS.dwellStay;
      if (memory) dwell += MS.dwellMemory + Math.max(0, s.photos.length - 1) * MS.extraPhoto;
      push({ kind: "dwell", cam, stop: s, memory }, d(dwell));
      const leg = legByFrom.get(si);
      if (leg && si < trip.lastStop) {
        const to = stopCam(leg.to);
        const seg = push({ kind: "travel", leg, from: cam, to }, d(legTravelMs(leg, settings)));
        leg.t0 = seg.t0;
        leg.t1 = seg.t1;
        leg.to.revealAt = seg.t1 - d(150);
        cam = to;
      }
    }
  }

  if (stops.length) push({ kind: "finale", from: cam, to: overview }, d(MS.finale));

  const mode = opts.mode ?? "journey";
  if (mode === "recap" && settings.showMemories) {
    const photos = stops.filter((s) => s.showMemory).flatMap((s) => s.photos.slice(0, 2)).slice(0, 16);
    if (photos.length) push({ kind: "montage", photos }, d(MS.montagePerPhoto * photos.length + 600));
  }
  if (settings.showStats && opts.stats) push({ kind: "stats" }, d(MS.stats));
  if (settings.outro) push({ kind: "outro" }, d(MS.outro));
  t += d(MS.tail);

  return {
    mode,
    title: opts.title ?? journeys[0]?.title ?? "My Journey",
    subtitle: opts.subtitle ?? "",
    settings,
    viewport,
    duration: Math.round(t),
    segments,
    trips,
    stops,
    legs,
    overview,
    stats: opts.stats ?? null,
    outroText: opts.outroText ?? (mode === "recap" ? "Where will you go next?" : opts.title ?? journeys[0]?.title ?? ""),
    outroSub: opts.outroSub ?? "",
  };
}

// ----------------------------------------------------------------- frame state

export type Overlay =
  | { type: "title"; alpha: number; p: number }
  | { type: "stop"; alpha: number; stop: PStop; memory: boolean; p: number }
  | { type: "leg"; alpha: number; leg: PLeg; p: number }
  | { type: "trip"; alpha: number; trip: PTrip; index: number }
  | { type: "montage"; photos: string[]; local: number; per: number; alpha: number }
  | { type: "stats"; alpha: number; local: number; len: number }
  | { type: "outro"; alpha: number; p: number };

export interface VehicleState {
  leg: PLeg;
  point: LngLat;
  bearing: number;
  alpha: number;
}

export interface Hud {
  alpha: number;
  km: number;
  cities: number;
  countries: number;
}

export interface Frame {
  t: number;
  camera: Camera;
  legProgress: number[];
  stopAlpha: number[];
  activeStop: number;
  vehicle: VehicleState | null;
  overlays: Overlay[];
  /** 0..1 darkening of the map behind full-screen cards. */
  dim: number;
  hud: Hud;
}

function findSegment(tl: Timeline, t: number): Segment | undefined {
  const segs = tl.segments;
  if (!segs.length) return undefined;
  let lo = 0, hi = segs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (segs[mid].t0 <= t) lo = mid;
    else hi = mid - 1;
  }
  return segs[lo];
}

function travelCamera(tl: Timeline, seg: Extract<Segment, { kind: "travel" }>, p: number, q: number): Camera {
  const { leg, from, to } = seg;
  if (tl.settings.camera === "static") return from;
  const z = zoomLevels(tl.viewport, tl.settings);
  const pos = pointAlong(leg.coords, leg.cum, q).point;
  const mid = pointAlong(leg.coords, leg.cum, 0.5).point;
  const legDeg = (angularDistance(leg.from.lngLat, leg.to.lngLat) * 180) / Math.PI;
  const zFit = Math.max(z.globe, Math.min(z.stop + 2.2, spanZoom(z.vmin, legDeg * 1.15)));
  const zEnds = lerp(from.zoom, to.zoom, smoothstep(0, 1, p));
  const b = bell(p, 0.42);
  const zoomingOut = zFit < zEnds;
  const zoom = zoomingOut ? lerp(zEnds, zFit, b) : lerp(zEnds, Math.min(zFit, zEnds + 1.4), b * 0.8);
  const center = zoomingOut ? greatCircleInterpolate(pos, mid, 0.5 * b) : pos;
  const basePitch = lerp(from.pitch, to.pitch, p);
  return { center, zoom, bearing: 0, pitch: basePitch * (1 - 0.75 * b) };
}

function withDrift(tl: Timeline, cam: Camera, t: number): Camera {
  if (tl.settings.camera !== "dynamic") return cam;
  return { ...cam, bearing: cam.bearing + 7 * Math.sin((2 * Math.PI * t) / 26000) };
}

export function frameAt(tl: Timeline, tIn: number): Frame {
  const t = Math.max(0, Math.min(tl.duration, tIn));
  const seg = findSegment(tl, t);
  const legProgress = tl.legs.map((l) => (l.t1 > l.t0 ? legEase[l.mode](clamp01((t - l.t0) / (l.t1 - l.t0))) : 0));
  const stopAlpha = tl.stops.map((s) => clamp01((t - s.revealAt) / 450));
  const overlays: Overlay[] = [];
  let camera: Camera = tl.overview;
  let vehicle: VehicleState | null = null;
  let activeStop = -1;
  let dim = 0;

  if (seg) {
    const len = seg.t1 - seg.t0;
    const local = t - seg.t0;
    const p = len > 0 ? clamp01(local / len) : 1;
    switch (seg.kind) {
      case "intro": {
        const e = easeOutCubic(p);
        camera = { ...seg.cam, center: [seg.cam.center[0] + 30 * (1 - e), seg.cam.center[1]] };
        overlays.push({ type: "title", alpha: fadeWindow(local, len, 800, 700), p });
        dim = 0.35 * fadeWindow(local, len, 1, 900);
        break;
      }
      case "approach": {
        camera = camLerp(seg.from, seg.to, easeInOutCubic(p), smoothstep(0.12, 1, p));
        break;
      }
      case "transition": {
        const e = easeInOutCubic(p);
        const base = camLerp(seg.from, seg.to, e);
        const z = zoomLevels(tl.viewport, tl.settings);
        const gap = (angularDistance(seg.from.center, seg.to.center) * 180) / Math.PI;
        const zOut = Math.max(z.globe, Math.min(base.zoom, spanZoom(z.vmin, gap * 1.2)));
        camera = { ...base, zoom: lerp(base.zoom, zOut, bell(p, 0.4)), pitch: base.pitch * (1 - bell(p)) };
        overlays.push({ type: "trip", alpha: fadeWindow(local, len, 500, 500), trip: tl.trips[seg.trip], index: seg.trip });
        break;
      }
      case "dwell": {
        camera = seg.cam;
        activeStop = seg.stop.index;
        overlays.push({ type: "stop", alpha: fadeWindow(local, len, 380, 380), stop: seg.stop, memory: seg.memory, p });
        break;
      }
      case "travel": {
        const q = legProgress[seg.leg.index];
        camera = travelCamera(tl, seg, p, q);
        const along = pointAlong(seg.leg.coords, seg.leg.cum, q);
        vehicle = {
          leg: seg.leg,
          point: along.point,
          bearing: along.bearing,
          alpha: Math.min(clamp01(p / 0.06), clamp01((1 - p) / 0.06)),
        };
        overlays.push({ type: "leg", alpha: fadeWindow(local, len, 350, 350), leg: seg.leg, p: q });
        break;
      }
      case "finale": {
        camera = camLerp(seg.from, seg.to, easeInOutCubic(p));
        break;
      }
      case "montage":
      case "stats":
      case "outro": {
        const fin = tl.segments.find((s) => s.kind === "finale");
        const since = fin ? t - fin.t1 : 0;
        const spin = tl.settings.mapStyle !== "flat" && tl.settings.camera !== "static" ? since * 0.004 : 0;
        camera = { ...tl.overview, center: [tl.overview.center[0] + spin, tl.overview.center[1]] };
        const target = seg.kind === "outro" ? 0.55 : 0.62;
        const prev = tl.segments[tl.segments.indexOf(seg) - 1];
        const prevDimmed = prev && (prev.kind === "montage" || prev.kind === "stats");
        dim = prevDimmed ? target : target * Math.min(1, local / 500);
        const a = fadeWindow(local, len, 600, 500);
        if (seg.kind === "montage") overlays.push({ type: "montage", photos: seg.photos, local, per: (len - 600) / seg.photos.length, alpha: a });
        if (seg.kind === "stats") overlays.push({ type: "stats", alpha: a, local, len });
        if (seg.kind === "outro") overlays.push({ type: "outro", alpha: fadeWindow(local, len, 700, 900), p });
        break;
      }
    }
  }
  camera = withDrift(tl, camera, t);

  // HUD counters: distance and places so far.
  let km = 0;
  tl.legs.forEach((l, i) => (km += l.km * legProgress[i]));
  const seenCities = new Set<string>();
  const seenCountries = new Set<string>();
  tl.stops.forEach((s, i) => {
    if (stopAlpha[i] > 0.5 && s.visited) {
      seenCities.add(`${s.name}|${s.countryCode}`);
      if (s.countryCode) seenCountries.add(s.countryCode);
    }
  });
  const fin = tl.segments.find((s) => s.kind === "finale");
  const firstMove = tl.segments.find((s) => s.kind === "dwell");
  const hudAlpha = firstMove
    ? Math.min(clamp01((t - firstMove.t0) / 600), fin ? clamp01((fin.t1 - t) / 600) : 1)
    : 0;

  return {
    t,
    camera,
    legProgress,
    stopAlpha,
    activeStop,
    vehicle,
    overlays,
    dim,
    hud: { alpha: hudAlpha, km, cities: seenCities.size, countries: seenCountries.size },
  };
}

/**
 * A "completed" frame for the interactive editor: every route drawn and every
 * stop visible; the camera is not used (the user controls it).
 */
export function staticFrame(tl: Timeline): Frame {
  return {
    t: tl.duration,
    camera: tl.overview,
    legProgress: tl.legs.map(() => 1),
    stopAlpha: tl.stops.map(() => 1),
    activeStop: -1,
    vehicle: null,
    overlays: [],
    dim: 0,
    hud: { alpha: 0, km: 0, cities: 0, countries: 0 },
  };
}
