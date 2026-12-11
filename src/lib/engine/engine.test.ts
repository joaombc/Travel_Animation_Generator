import { test } from "node:test";
import assert from "node:assert/strict";
import { greatCircle, haversineKm } from "../geo/sphere.ts";
import { buildTimeline, frameAt } from "./timeline.ts";
import { DEFAULT_SETTINGS, withDefaults } from "./presets.ts";
import { computeStats } from "../stats.ts";
import { sampleJourneys } from "../sample.ts";

test("great circle across the date line stays continuous", () => {
  const tokyo: [number, number] = [139.65, 35.68];
  const houston: [number, number] = [-95.37, 29.76];
  const pts = greatCircle(tokyo, houston);
  for (let i = 1; i < pts.length; i++) assert.ok(Math.abs(pts[i][0] - pts[i - 1][0]) < 10);
  // Goes east over the Pacific (unwrapped past 180) rather than west over Asia/Europe.
  assert.ok(pts[pts.length - 1][0] > 180);
  const north = Math.max(...pts.map((p) => p[1]));
  assert.ok(north > 40, "great circle bows toward the pole");
});

test("haversine Brasília → Rio is about 930 km", () => {
  const km = haversineKm([-47.88, -15.79], [-43.17, -22.91]);
  assert.ok(km > 900 && km < 960, String(km));
});

test("frames are deterministic and the timeline is well-formed", () => {
  const [j] = sampleJourneys();
  const tl = buildTimeline([j], DEFAULT_SETTINGS, { width: 1280, height: 720 });
  const tl2 = buildTimeline([j], DEFAULT_SETTINGS, { width: 1280, height: 720 });
  assert.equal(tl.duration, tl2.duration);
  for (let i = 1; i < tl.segments.length; i++) assert.equal(tl.segments[i].t0, tl.segments[i - 1].t1);
  for (const t of [0, 1234.5, tl.duration / 2, tl.duration]) {
    assert.deepEqual(frameAt(tl, t), frameAt(tl2, t));
  }
  const end = frameAt(tl, tl.duration);
  assert.ok(end.legProgress.every((p) => p === 1));
  assert.ok(Number.isFinite(end.camera.zoom));
});

test("camera is continuous at segment boundaries", () => {
  const [j] = sampleJourneys();
  const tl = buildTimeline([j], DEFAULT_SETTINGS, { width: 1280, height: 720 });
  for (const s of tl.segments) {
    if (s.kind === "stats" || s.kind === "outro" || s.kind === "montage") continue;
    const a = frameAt(tl, s.t0 - 0.01).camera;
    const b = frameAt(tl, s.t0 + 0.01).camera;
    assert.ok(Math.abs(a.zoom - b.zoom) < 0.05, `zoom jump at ${s.kind}`);
    assert.ok(haversineKm(a.center, b.center) < 50, `center jump at ${s.kind}`);
  }
});

test("layovers are excluded from visited stats unless marked", () => {
  const [j] = sampleJourneys();
  const base = computeStats([j]);
  assert.equal(base.cities, 6);
  const withLayover = structuredClone(j);
  withLayover.stops[2].kind = "layover";
  assert.equal(computeStats([withLayover]).cities, 5);
  withLayover.stops[2].countAsVisited = true;
  assert.equal(computeStats([withLayover]).cities, 6);
  assert.equal(base.flights, 4);
  assert.equal(base.countries, 5);
  assert.equal(base.continents, 3);
});

test("overview of a round-the-world trip stays near the equator, not a pole", () => {
  const [j] = sampleJourneys();
  const tl = buildTimeline([j], DEFAULT_SETTINGS, { width: 1280, height: 720 });
  assert.ok(Math.abs(tl.overview.center[1]) < 50, String(tl.overview.center));
});

test("a stop with several photos dwells longer and shows them in order", () => {
  const [j] = sampleJourneys();
  const settings = { ...DEFAULT_SETTINGS, showMemories: true };
  const size = { width: 1280, height: 720 };
  const stopId = j.stops[1].id;
  const withPhotos = (n: number) => ({
    ...j,
    stops: j.stops.map((s) => (s.id === stopId ? { ...s, showMemory: true, photos: Array.from({ length: n }, (_, i) => `/p${i}.jpg`) } : { ...s, photos: [] })),
  });
  const dwell = (n: number) => buildTimeline([withPhotos(n)], settings, size).segments.find((s) => s.kind === "dwell" && s.stop.id === stopId)!;
  const one = dwell(1), three = dwell(3), ten = dwell(10);
  assert.ok(three.t1 - three.t0 > one.t1 - one.t0);
  assert.equal(ten.kind === "dwell" && ten.stop.photos.length, 4, "the video uses at most 4 photos per stop");

  // The recap montage takes at most 2 photos from each stop.
  const recap = buildTimeline([withPhotos(10)], settings, size, { mode: "recap" });
  const montage = recap.segments.find((s) => s.kind === "montage");
  assert.ok(montage && montage.kind === "montage" && montage.photos.length === 2);
});

const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1, `${a} ≈ ${b}`);

test("travel time follows the leg, then the mode setting, then distance", () => {
  const [j] = sampleJourneys();
  const size = { width: 1280, height: 720 };
  const travel = (journey: typeof j, settings = DEFAULT_SETTINGS) =>
    buildTimeline([journey], settings, size).segments.filter((s) => s.kind === "travel").map((s) => s.t1 - s.t0);

  const auto = travel(j);
  // Every flight set to 4 s; the ship leg keeps its automatic time.
  const flights = travel(j, { ...DEFAULT_SETTINGS, travelTime: { plane: 4 } });
  j.legs.forEach((l, i) => near(flights[i], l.mode === "plane" ? 4000 : auto[i]));

  // One leg's own time wins over the mode setting.
  const own = { ...j, legs: j.legs.map((l, i) => (i === 0 ? { ...l, durationSec: 9 } : l)) };
  near(travel(own, { ...DEFAULT_SETTINGS, travelTime: { plane: 4 } })[0], 9000);

  // Speed scales chosen times too, so "fit to length" still works.
  near(travel(j, { ...DEFAULT_SETTINGS, travelTime: { plane: 4 }, speed: 2 })[0], 2000);
});

test("stop time sets the dwell, and layovers get 40% of it", () => {
  const [j] = sampleJourneys();
  const tl = buildTimeline([j], { ...DEFAULT_SETTINGS, stopTime: 5, showMemories: false }, { width: 1280, height: 720 });
  for (const s of tl.segments) {
    if (s.kind !== "dwell") continue;
    near(s.t1 - s.t0, s.stop.kind === "layover" ? 2000 : 5000);
  }
});

test("stored timing values are clamped and junk is dropped", () => {
  const s = withDefaults({ travelTime: { plane: 999, car: -3, ship: "fast" as unknown as number, nope: 5 } as never, stopTime: Number.NaN });
  assert.deepEqual(s.travelTime, { plane: 30, car: 0.5 });
  assert.equal(s.stopTime, undefined);
});
