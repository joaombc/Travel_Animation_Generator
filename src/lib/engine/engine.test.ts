import { test } from "node:test";
import assert from "node:assert/strict";
import { greatCircle, haversineKm } from "../geo/sphere.ts";
import { buildTimeline, frameAt } from "./timeline.ts";
import { DEFAULT_SETTINGS } from "./presets.ts";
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
