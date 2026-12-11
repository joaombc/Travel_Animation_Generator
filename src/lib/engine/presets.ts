import type { AnimationSettings, PresetId } from "../types.ts";
import { TRANSPORT_MODES } from "../types.ts";

export const DEFAULT_SETTINGS: AnimationSettings = {
  preset: "cinematic",
  mapStyle: "night",
  routeColor: "#f5c46b",
  accentColor: "#ffffff",
  markerStyle: "glow",
  font: "serif",
  camera: "dynamic",
  pitch: 35,
  speed: 1,
  travelTime: {},
  routeWidth: 3,
  showLabels: true,
  showFlags: true,
  showDates: true,
  showMemories: true,
  showIcons: true,
  showRoutes: true,
  showStats: true,
  intro: true,
  outro: true,
  music: { kind: "ambient", volume: 0.6 },
};

export interface PresetDef {
  id: PresetId;
  name: string;
  tagline: string;
  swatch: [string, string];
  settings: Partial<AnimationSettings>;
}

export const PRESETS: PresetDef[] = [
  {
    id: "cinematic",
    name: "Cinematic",
    tagline: "Sweeping camera moves and serif titles",
    swatch: ["#0b1220", "#f5c46b"],
    settings: {
      mapStyle: "night", routeColor: "#f5c46b", accentColor: "#ffffff", markerStyle: "glow",
      font: "serif", camera: "dynamic", pitch: 40, routeWidth: 3,
    },
  },
  {
    id: "minimalist",
    name: "Minimalist",
    tagline: "Thin lines on a flat map",
    swatch: ["#e9e6df", "#111111"],
    settings: {
      mapStyle: "flat", routeColor: "#111111", accentColor: "#111111", markerStyle: "dot",
      font: "sans", camera: "smooth", pitch: 0, routeWidth: 1.6, showFlags: false, showMemories: false,
    },
  },
  {
    id: "documentary",
    name: "Travel Documentary",
    tagline: "Satellite imagery with detailed labels",
    swatch: ["#1b2a1f", "#ffe3a3"],
    settings: {
      mapStyle: "satellite", routeColor: "#ffe3a3", accentColor: "#ffffff", markerStyle: "ring",
      font: "serif", camera: "dynamic", pitch: 30, routeWidth: 2.6, showFlags: true, showDates: true,
    },
  },
  {
    id: "flight-tracker",
    name: "Flight Tracker",
    tagline: "Neon routes and flight data on a dark map",
    swatch: ["#05070b", "#38e1ff"],
    settings: {
      mapStyle: "dark", routeColor: "#38e1ff", accentColor: "#38e1ff", markerStyle: "ring",
      font: "mono", camera: "smooth", pitch: 0, routeWidth: 2.2,
    },
  },
];

export function applyPreset(current: AnimationSettings, id: PresetId): AnimationSettings {
  const p = PRESETS.find((x) => x.id === id);
  return { ...current, ...(p?.settings ?? {}), preset: id };
}

/** Travel and stop times users can pick, in seconds at 1× speed. */
export const TRAVEL_SECONDS = { min: 0.5, max: 30 };
export const STOP_SECONDS = { min: 0.3, max: 20 };

/** A duration in seconds within range, or undefined when it isn't a usable number. */
export function clampSeconds(v: unknown, range: { min: number; max: number }): number | undefined {
  const n = typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? Math.round(Math.min(range.max, Math.max(range.min, n)) * 10) / 10 : undefined;
}

function cleanTravelTime(v: unknown): AnimationSettings["travelTime"] {
  const out: AnimationSettings["travelTime"] = {};
  if (v && typeof v === "object")
    for (const m of TRANSPORT_MODES) {
      const sec = clampSeconds((v as Record<string, unknown>)[m], TRAVEL_SECONDS);
      if (sec !== undefined) out[m] = sec;
    }
  return out;
}

export function withDefaults(s: Partial<AnimationSettings> | undefined): AnimationSettings {
  const merged = { ...DEFAULT_SETTINGS, ...(s ?? {}), music: { ...DEFAULT_SETTINGS.music, ...(s?.music ?? {}) } };
  merged.travelTime = cleanTravelTime(s?.travelTime);
  merged.stopTime = clampSeconds(s?.stopTime, STOP_SECONDS);
  return merged;
}

export const ROUTE_COLORS = ["#f5c46b", "#ff6b6b", "#38e1ff", "#7cf29a", "#c792ff", "#ffffff", "#111111", "#ff9f43"];
