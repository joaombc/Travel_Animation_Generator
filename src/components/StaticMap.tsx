"use client";
import { useMemo } from "react";
import type { Journey, LngLat } from "@/lib/types";
import { localRoute } from "@/lib/transport";
import { unwrapLngs } from "@/lib/geo/sphere";

const TILE = 256;
const W = 640;
const H = 300;
const TILE_URL = (z: number, x: number, y: number) =>
  `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${y}/${x}`;

/** Web Mercator world pixel at zoom z. Longitudes may be unwrapped past ±180. */
function project([lng, lat]: LngLat, z: number): [number, number] {
  const size = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [((lng + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

/** Each leg's route, in one continuous longitude frame so date-line crossings stay joined. */
export function journeyLines(journey: Journey): LngLat[][] {
  const lines: LngLat[][] = journey.legs.map((leg, i) => {
    if (leg.route?.coords?.length) return leg.route.coords;
    const a = journey.stops[i]?.place, b = journey.stops[i + 1]?.place;
    return a && b ? localRoute(leg.mode, [a.lng, a.lat], [b.lng, b.lat]).coords : [];
  });
  const flat = unwrapLngs(lines.flat());
  let k = 0;
  return lines.map((l) => l.map(() => flat[k++]));
}

/**
 * A static street-map thumbnail with the journey's route on top.
 * It lays out raster tiles itself, so a feed of cards costs no WebGL contexts.
 */
export function StaticMap({ journey, className = "", color = "#f2541b" }: { journey: Journey; className?: string; color?: string }) {
  const view = useMemo(() => {
    const lines = journeyLines(journey);
    const pts = lines.flat();
    if (!pts.length) for (const s of journey.stops) pts.push([s.place.lng, s.place.lat]);
    if (!pts.length) return null;
    // Pick the closest zoom that still fits everything with some padding.
    let z = 0;
    for (let zz = 11; zz >= 0; zz--) {
      const xy = pts.map((p) => project(p, zz));
      const w = Math.max(...xy.map((p) => p[0])) - Math.min(...xy.map((p) => p[0]));
      const h = Math.max(...xy.map((p) => p[1])) - Math.min(...xy.map((p) => p[1]));
      if (w <= W * 0.8 && h <= H * 0.72) { z = zz; break; }
    }
    const xy = pts.map((p) => project(p, z));
    const cx = (Math.max(...xy.map((p) => p[0])) + Math.min(...xy.map((p) => p[0]))) / 2;
    const cy = (Math.max(...xy.map((p) => p[1])) + Math.min(...xy.map((p) => p[1]))) / 2;
    const ox = cx - W / 2, oy = cy - H / 2;
    const n = 2 ** z;
    const tiles: { key: string; src: string; left: number; top: number }[] = [];
    for (let tx = Math.floor(ox / TILE); tx * TILE < ox + W; tx++) {
      for (let ty = Math.max(0, Math.floor(oy / TILE)); ty * TILE < oy + H && ty < n; ty++) {
        const wx = ((tx % n) + n) % n;
        tiles.push({ key: `${tx}/${ty}`, src: TILE_URL(z, wx, ty), left: tx * TILE - ox, top: ty * TILE - oy });
      }
    }
    const toPx = (p: LngLat) => { const [x, y] = project(p, z); return [x - ox, y - oy] as const; };
    const paths = lines.filter((l) => l.length > 1).map((l) => l.map((p, i) => { const [x, y] = toPx(p); return `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`; }).join(""));
    const stops = lines.length && lines.some((l) => l.length)
      ? [lines.find((l) => l.length)![0], ...lines.filter((l) => l.length).map((l) => l[l.length - 1])]
      : [pts[0]];
    return { tiles, paths, stops: stops.map(toPx) };
  }, [journey]);

  if (!view) return <div className={`grid place-items-center bg-[#eef0f2] text-xs text-muted ${className}`}>No destinations yet</div>;
  const pct = (v: number, of: number) => `${(v / of) * 100}%`;
  return (
    <div className={`relative overflow-hidden bg-[#cfdde6] ${className}`} style={{ aspectRatio: `${W} / ${H}` }}>
      {view.tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={t.key} src={t.src} alt="" loading="lazy" draggable={false} className="absolute max-w-none select-none"
          style={{ left: pct(t.left, W), top: pct(t.top, H), width: pct(TILE, W), height: pct(TILE, H) }} />
      ))}
      <svg viewBox={`0 0 ${W} ${H}`} className="absolute inset-0 h-full w-full" aria-hidden>
        {view.paths.map((d, i) => (
          <g key={i}>
            <path d={d} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" />
            <path d={d} fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
          </g>
        ))}
        {view.stops.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i === 0 ? 6 : 4.5} fill={i === 0 ? "#1f9d55" : i === view.stops.length - 1 ? "#242428" : "#fff"} stroke={i === 0 || i === view.stops.length - 1 ? "#fff" : color} strokeWidth={2} />
        ))}
      </svg>
      <span className="absolute bottom-1 right-1.5 text-[9px] text-black/45">Esri, OpenStreetMap</span>
    </div>
  );
}
