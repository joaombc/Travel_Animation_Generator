"use client";
import maplibregl, { type Map as MLMap } from "maplibre-gl";
import type { Camera } from "../engine/timeline.ts";
import type { MapStyleId } from "../types.ts";
import { nearestLng, angularDistance } from "../geo/sphere.ts";
import { MAP_STYLES } from "./mapStyles.ts";
import type { Projector } from "./renderer.ts";

export function createMap(
  container: HTMLElement,
  styleId: MapStyleId,
  opts: { interactive?: boolean; pixelRatio?: number; preserveDrawingBuffer?: boolean; center?: [number, number]; zoom?: number } = {},
): MLMap {
  const def = MAP_STYLES[styleId];
  const map = new maplibregl.Map({
    container,
    style: def.style,
    center: opts.center ?? [-30, 15],
    zoom: opts.zoom ?? 1.6,
    interactive: opts.interactive ?? true,
    attributionControl: { compact: true },
    pixelRatio: opts.pixelRatio,
    fadeDuration: 0,
    maxPitch: 70,
    renderWorldCopies: true,
    canvasContextAttributes: { preserveDrawingBuffer: !!opts.preserveDrawingBuffer, antialias: true },
  });
  map.on("style.load", () => applyProjection(map, styleId));
  return map;
}

export function applyProjection(map: MLMap, styleId: MapStyleId) {
  map.setProjection({ type: MAP_STYLES[styleId].globe ? "globe" : "mercator" });
}

export function setMapStyle(map: MLMap, styleId: MapStyleId) {
  map.setStyle(MAP_STYLES[styleId].style, { diff: false });
  map.once("style.load", () => applyProjection(map, styleId));
}

export function applyCamera(map: MLMap, cam: Camera) {
  map.jumpTo({ center: cam.center, zoom: cam.zoom, bearing: cam.bearing, pitch: cam.pitch });
}

/** Projects geographic points to device pixels on the overlay canvas, hiding points behind the globe. */
export function mapProjector(map: MLMap, dpr: number): Projector {
  const canvas = map.getCanvas();
  const center = map.getCenter();
  const globe = map.getProjection()?.type === "globe";
  const transform = (map as unknown as { transform?: { isLocationOccluded?: (l: maplibregl.LngLat) => boolean } }).transform;
  const occluded = transform?.isLocationOccluded?.bind(transform);
  return {
    width: canvas.width,
    height: canvas.height,
    project([lng, lat]) {
      if (globe) {
        let hidden = false;
        if (occluded) hidden = occluded(new maplibregl.LngLat(((lng + 540) % 360) - 180, lat));
        else hidden = angularDistance([center.lng, center.lat], [lng, lat]) > Math.PI * 0.48;
        const p = map.project([lng, lat]);
        return { x: p.x * dpr, y: p.y * dpr, visible: !hidden };
      }
      const p = map.project([nearestLng(lng, center.lng), lat]);
      return { x: p.x * dpr, y: p.y * dpr, visible: true };
    },
  };
}

/** Mulberry32: deterministic PRNG so the starfield is identical in preview and export. */
function prng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Space backdrop drawn behind the globe (in exports; the live view uses the same via CSS canvas). */
export function drawSpace(ctx: CanvasRenderingContext2D, styleId: MapStyleId, W: number, H: number) {
  const def = MAP_STYLES[styleId];
  const g = ctx.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.hypot(W, H) / 2);
  g.addColorStop(0, def.space[0]);
  g.addColorStop(1, def.space[1]);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  if (!def.globe) return;
  const rnd = prng(1337);
  const n = Math.round((W * H) / 2600);
  const u = Math.min(W, H) / 1000;
  for (let i = 0; i < n; i++) {
    const x = rnd() * W, y = rnd() * H;
    const r = (rnd() ** 3 * 1.4 + 0.3) * u * 1.2;
    ctx.globalAlpha = 0.25 + rnd() * 0.6;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
