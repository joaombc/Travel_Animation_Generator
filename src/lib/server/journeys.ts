import "server-only";
import crypto from "node:crypto";
import { db, nowIso } from "./db.ts";
import type { Journey, Leg, SavedPreset, Stop } from "../types.ts";
import { MAX_STOP_PHOTOS } from "../types.ts";
import { TRANSPORT_MODES } from "../types.ts";
import { TRAVEL_SECONDS, clampSeconds, withDefaults } from "../engine/presets.ts";

interface JourneyRow {
  id: string;
  user_id: string;
  title: string;
  year: number;
  data: string;
  share_id: string | null;
  is_public: number;
  created_at: string;
  updated_at: string;
}

function fromRow(r: JourneyRow): Journey {
  const data = JSON.parse(r.data) as Pick<Journey, "stops" | "legs" | "settings">;
  return {
    id: r.id,
    title: r.title,
    year: Number(r.year),
    stops: data.stops ?? [],
    legs: data.legs ?? [],
    settings: withDefaults(data.settings),
    shareId: r.share_id,
    isPublic: !!Number(r.is_public),
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

const str = (v: unknown, max = 500) => (typeof v === "string" ? v.slice(0, max) : undefined);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
const MEDIA = /^\/api\/files\/[\w.-]+$/;

/** Validate and normalize a client-supplied journey payload. */
export function sanitize(input: Partial<Journey>): Pick<Journey, "title" | "year" | "stops" | "legs" | "settings"> {
  const stops: Stop[] = (Array.isArray(input.stops) ? input.stops : []).slice(0, 500).map((s) => {
    const p = s?.place ?? ({} as Stop["place"]);
    const lat = num(p.lat), lng = num(p.lng);
    if (lat === undefined || lng === undefined || Math.abs(lat) > 90) throw new Error("Invalid coordinates");
    return {
      id: str(s.id, 64) || crypto.randomUUID(),
      place: {
        name: str(p.name, 200) || "Unnamed place",
        country: str(p.country, 100) || "",
        countryCode: (str(p.countryCode, 2) || "").toUpperCase(),
        lat,
        lng: lng >= -180 && lng <= 180 ? lng : ((((lng + 180) % 360) + 360) % 360) - 180,
        kind: (["city", "airport", "country", "place"] as const).find((k) => k === p.kind),
        region: str(p.region, 100),
      },
      arrival: date(s.arrival),
      departure: date(s.departure),
      kind: s.kind === "layover" ? "layover" : "stay",
      countAsVisited: !!s.countAsVisited,
      notes: str(s.notes, 2000),
      photos: (Array.isArray(s.photos) ? s.photos : []).filter((u) => typeof u === "string" && MEDIA.test(u)).slice(0, MAX_STOP_PHOTOS),
      showMemory: s.showMemory !== false,
    };
  });
  const legs: Leg[] = (Array.isArray(input.legs) ? input.legs : []).slice(0, 500).map((l) => ({
    id: str(l.id, 64) || crypto.randomUUID(),
    fromId: str(l.fromId, 64) || "",
    toId: str(l.toId, 64) || "",
    mode: TRANSPORT_MODES.includes(l.mode) ? l.mode : "plane",
    customLabel: str(l.customLabel, 40),
    durationSec: clampSeconds(l.durationSec, TRAVEL_SECONDS),
    route:
      l.route && Array.isArray(l.route.coords)
        ? {
            coords: l.route.coords
              .slice(0, 5000)
              .filter((c) => Array.isArray(c) && Number.isFinite(c[0]) && Number.isFinite(c[1]))
              .map((c) => [Math.round(c[0] * 1e5) / 1e5, Math.round(c[1] * 1e5) / 1e5] as [number, number]),
            source: (["great-circle", "road", "illustrative"] as const).find((x) => x === l.route!.source) ?? "illustrative",
            distanceKm: num(l.route.distanceKm) ?? 0,
            provider: str(l.route.provider, 60),
          }
        : undefined,
  }));
  const year = num(input.year);
  return {
    title: str(input.title, 120)?.trim() || "Untitled journey",
    year: year && year > 1900 && year < 2200 ? Math.round(year) : new Date().getFullYear(),
    stops,
    legs,
    settings: withDefaults(input.settings),
  };
}

export async function listJourneys(userId: string): Promise<Journey[]> {
  const rows = await db().all<JourneyRow>("SELECT * FROM journeys WHERE user_id = ? ORDER BY year DESC, updated_at DESC", [userId]);
  return rows.map(fromRow);
}

export async function getJourney(userId: string, id: string): Promise<Journey | null> {
  const r = await db().get<JourneyRow>("SELECT * FROM journeys WHERE id = ? AND user_id = ?", [id, userId]);
  return r ? fromRow(r) : null;
}

export async function getShared(shareId: string): Promise<Journey | null> {
  const r = await db().get<JourneyRow>("SELECT * FROM journeys WHERE share_id = ? AND is_public = 1", [shareId]);
  if (!r) return null;
  const j = fromRow(r);
  return { ...j, id: "shared" };
}

export async function createJourney(userId: string, input: Partial<Journey>): Promise<Journey> {
  const clean = sanitize(input);
  const id = crypto.randomUUID();
  const now = nowIso();
  await db().run(
    "INSERT INTO journeys (id, user_id, title, year, data, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    [id, userId, clean.title, clean.year, JSON.stringify({ stops: clean.stops, legs: clean.legs, settings: clean.settings }), now, now],
  );
  return (await getJourney(userId, id))!;
}

export async function updateJourney(userId: string, id: string, input: Partial<Journey>): Promise<Journey | null> {
  const clean = sanitize(input);
  await db().run(
    "UPDATE journeys SET title = ?, year = ?, data = ?, updated_at = ? WHERE id = ? AND user_id = ?",
    [clean.title, clean.year, JSON.stringify({ stops: clean.stops, legs: clean.legs, settings: clean.settings }), nowIso(), id, userId],
  );
  return getJourney(userId, id);
}

export async function deleteJourney(userId: string, id: string) {
  await db().run("DELETE FROM journeys WHERE id = ? AND user_id = ?", [id, userId]);
}

export async function setSharing(userId: string, id: string, isPublic: boolean): Promise<Journey | null> {
  const j = await getJourney(userId, id);
  if (!j) return null;
  const shareId = j.shareId || crypto.randomBytes(9).toString("base64url");
  await db().run("UPDATE journeys SET share_id = ?, is_public = ? WHERE id = ? AND user_id = ?", [shareId, isPublic, id, userId]);
  return getJourney(userId, id);
}

export async function listPresets(userId: string): Promise<SavedPreset[]> {
  const rows = await db().all<{ id: string; name: string; settings: string }>(
    "SELECT id, name, settings FROM presets WHERE user_id = ? ORDER BY created_at DESC",
    [userId],
  );
  return rows.map((r) => ({ id: r.id, name: r.name, settings: withDefaults(JSON.parse(r.settings)) }));
}

export async function createPreset(userId: string, name: string, settings: unknown): Promise<SavedPreset> {
  const id = crypto.randomUUID();
  const s = withDefaults(settings as Journey["settings"]);
  await db().run("INSERT INTO presets (id, user_id, name, settings, created_at) VALUES (?, ?, ?, ?, ?)", [
    id, userId, name.slice(0, 60) || "My preset", JSON.stringify(s), nowIso(),
  ]);
  return { id, name, settings: s };
}

export async function deletePreset(userId: string, id: string) {
  await db().run("DELETE FROM presets WHERE id = ? AND user_id = ?", [id, userId]);
}
