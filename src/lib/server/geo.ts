import "server-only";
import { db, nowIso } from "./db.ts";
import type { LngLat, Place, RouteGeometry } from "../types.ts";
import { countryName } from "../geo/countries.ts";
import { searchBuiltin } from "../geo/places.ts";
import { simplify, polylineKm, unwrapLngs } from "../geo/sphere.ts";

const GEOCODER = process.env.GEOCODER_URL || "https://photon.komoot.io/api/";
const ROUTER = process.env.ROUTER_URL || "https://routing.openstreetmap.de";
const UA = process.env.GEO_USER_AGENT || "TravelAnimationGenerator/0.1";
const DAY = 86_400_000;

// ------------------------------------------------------------------ caching

const memory = new Map<string, { at: number; value: unknown }>();

async function cached<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const m = memory.get(key);
  if (m && Date.now() - m.at < ttlMs) return m.value as T;
  const row = await db().get<{ value: string; created_at: string }>("SELECT value, created_at FROM geo_cache WHERE key = ?", [key]);
  if (row && Date.now() - Date.parse(row.created_at) < ttlMs) {
    const v = JSON.parse(row.value) as T;
    memory.set(key, { at: Date.parse(row.created_at), value: v });
    return v;
  }
  const value = await load();
  memory.set(key, { at: Date.now(), value });
  if (memory.size > 2000) memory.delete(memory.keys().next().value!);
  await db().run(
    "INSERT INTO geo_cache (key, value, created_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, created_at = excluded.created_at",
    [key, JSON.stringify(value), nowIso()],
  );
  return value;
}

// ---------------------------------------------------- upstream rate limiting

const lastCall = new Map<string, number>();
/** Serialize calls per upstream host with a minimum spacing, to respect public service policies. */
async function throttle(host: string, minGapMs: number) {
  const now = Date.now();
  const next = Math.max(now, (lastCall.get(host) ?? 0) + minGapMs);
  lastCall.set(host, next);
  if (next > now) await new Promise((r) => setTimeout(r, next - now));
}

const clientHits = new Map<string, number[]>();
/** Sliding-window limiter per client key. Returns false when over the limit. */
export function allowClient(key: string, limit = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const hits = (clientHits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (hits.length >= limit) {
    clientHits.set(key, hits);
    return false;
  }
  hits.push(now);
  clientHits.set(key, hits);
  return true;
}

async function fetchJson(url: string, timeoutMs: number): Promise<unknown> {
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`Upstream ${res.status}`);
  return res.json();
}

// ---------------------------------------------------------------- geocoding

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    country?: string;
    countrycode?: string;
    state?: string;
    city?: string;
    osm_key?: string;
    osm_value?: string;
    type?: string;
  };
}

const PLACE_RANK: Record<string, number> = { city: 0, town: 1, aerodrome: 0, country: 2, state: 3, island: 2, village: 3 };

export interface GeocodeResult {
  results: Place[];
  source: "geocoder" | "offline";
  error?: string;
}

export async function geocode(qIn: string): Promise<GeocodeResult> {
  const q = qIn.trim().slice(0, 120);
  if (q.length < 2) return { results: [], source: "offline" };
  try {
    const results = await cached(`geo:${q.toLowerCase()}`, 30 * DAY, async () => {
      await throttle("geocoder", 250);
      const url = `${GEOCODER}?q=${encodeURIComponent(q)}&limit=12&lang=en`;
      const data = (await fetchJson(url, 6000)) as { features?: PhotonFeature[] };
      const out: Place[] = [];
      const seen = new Set<string>();
      for (const f of data.features ?? []) {
        const p = f.properties;
        const isAirport = p.osm_key === "aeroway" && p.osm_value === "aerodrome";
        const isPlace = p.osm_key === "place" || p.type === "city" || p.type === "country" || p.type === "state";
        if (!isAirport && !isPlace && p.osm_key !== "boundary" && p.osm_key !== "tourism") continue;
        const cc = (p.countrycode ?? "").toUpperCase();
        const name = p.name ?? p.city ?? "";
        if (!name) continue;
        const key = `${name}|${cc}|${p.state ?? ""}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const [lng, lat] = f.geometry.coordinates;
        out.push({
          name,
          country: p.country ?? (cc ? countryName(cc, cc) : ""),
          countryCode: cc,
          lat,
          lng,
          kind: isAirport ? "airport" : p.type === "country" || p.osm_value === "country" ? "country" : p.osm_value === "city" || p.osm_value === "town" || p.type === "city" ? "city" : "place",
          region: p.state && p.state !== name ? p.state : undefined,
        });
      }
      out.sort((a, b) => (PLACE_RANK[a.kind === "airport" ? "aerodrome" : a.kind ?? ""] ?? 5) - (PLACE_RANK[b.kind === "airport" ? "aerodrome" : b.kind ?? ""] ?? 5));
      return out.slice(0, 8);
    });
    // Merge in built-in matches for instant, well-known results.
    const builtin = searchBuiltin(q, 3).filter((b) => !results.some((r) => r.name === b.name && r.countryCode === b.countryCode));
    return { results: [...results, ...builtin].slice(0, 10), source: "geocoder" };
  } catch (e) {
    return { results: searchBuiltin(q, 8), source: "offline", error: e instanceof Error ? e.message : "Geocoder unavailable" };
  }
}

// ------------------------------------------------------------------ routing

export type RoadProfile = "car" | "bike" | "foot";

export async function roadRoute(profile: RoadProfile, a: LngLat, b: LngLat): Promise<RouteGeometry | null> {
  const r5 = (n: number) => n.toFixed(5);
  const key = `route:${profile}:${r5(a[0])},${r5(a[1])};${r5(b[0])},${r5(b[1])}`;
  return cached(key, 30 * DAY, async () => {
    await throttle("router", 1000);
    const url = `${ROUTER}/routed-${profile}/route/v1/driving/${r5(a[0])},${r5(a[1])};${r5(b[0])},${r5(b[1])}?overview=full&geometries=geojson`;
    try {
      const data = (await fetchJson(url, 12000)) as {
        code?: string;
        routes?: { distance: number; geometry: { coordinates: LngLat[] } }[];
      };
      const route = data.routes?.[0];
      if (data.code !== "Ok" || !route || route.geometry.coordinates.length < 2) return null;
      let coords = route.geometry.coordinates;
      let tol = 0.0008;
      while (coords.length > 1500 && tol < 0.05) {
        coords = simplify(route.geometry.coordinates, tol);
        tol *= 2;
      }
      coords = unwrapLngs(coords.map(([x, y]) => [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5] as LngLat));
      return {
        coords,
        source: "road" as const,
        distanceKm: route.distance / 1000 || polylineKm(coords),
        provider: "OSRM / OpenStreetMap",
      };
    } catch {
      // Don't cache transient failures: rethrow so `cached` skips the write.
      throw new Error("Routing service unavailable");
    }
  });
}
