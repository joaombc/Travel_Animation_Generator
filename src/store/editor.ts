"use client";
import { create } from "zustand";
import type { AnimationSettings, Journey, Leg, Place, PresetId, Stop, TransportMode } from "@/lib/types";
import { TRANSPORT, localRoute, suggestMode, wantsRoadRoute } from "@/lib/transport";
import { applyPreset } from "@/lib/engine/presets";
import { api } from "@/lib/api";

export type SaveState = "idle" | "saving" | "saved" | "error";

interface EditorState {
  journey: Journey | null;
  /** Increments on every user edit; autosave watches it. */
  version: number;
  save: SaveState;
  saveError?: string;
  routing: Record<string, "loading" | "failed">;
  selectedStop: string | null;
  load(j: Journey): void;
  setTitle(t: string): void;
  setYear(y: number): void;
  addStop(p: Place): void;
  removeStop(id: string): void;
  moveStop(from: number, to: number): void;
  updateStop(id: string, patch: Partial<Stop>): void;
  setLegMode(legId: string, mode: TransportMode, customLabel?: string): void;
  /** Seconds the leg's travel lasts at 1× speed; undefined goes back to the journey setting. */
  setLegDuration(legId: string, sec: number | undefined): void;
  updateSettings(patch: Partial<AnimationSettings>): void;
  applyPreset(id: PresetId): void;
  selectStop(id: string | null): void;
  setSave(s: SaveState, err?: string): void;
}

const uid = () => crypto.randomUUID();

function syncLegs(stops: Stop[], old: Leg[]): Leg[] {
  const legs: Leg[] = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[i], b = stops[i + 1];
    const keep = old.find((l) => l.fromId === a.id && l.toId === b.id);
    if (keep) {
      legs.push(keep);
      continue;
    }
    // Reordered: reuse the transport choice that previously left this stop, if any.
    const prev = old.find((l) => l.fromId === a.id);
    const mode = prev?.mode ?? suggestMode([a.place.lng, a.place.lat], [b.place.lng, b.place.lat]);
    legs.push({ id: uid(), fromId: a.id, toId: b.id, mode, customLabel: prev?.customLabel });
  }
  return legs;
}

function inferYear(stops: Stop[], fallback: number): number {
  const d = stops.flatMap((s) => [s.arrival, s.departure]).filter(Boolean).sort()[0];
  return d ? Number(d.slice(0, 4)) : fallback;
}

export const useEditor = create<EditorState>((set, get) => {
  /** Give every leg a route: instant local geometry, upgraded to real road routing when available. */
  const resolveRoutes = () => {
    const j = get().journey;
    if (!j) return;
    let changed = false;
    const legs = j.legs.map((leg) => {
      if (leg.route) return leg;
      const a = j.stops.find((s) => s.id === leg.fromId)!;
      const b = j.stops.find((s) => s.id === leg.toId)!;
      changed = true;
      return { ...leg, route: localRoute(leg.mode, [a.place.lng, a.place.lat], [b.place.lng, b.place.lat]) };
    });
    if (changed) set({ journey: { ...j, legs } });

    for (const leg of legs) {
      const meta = TRANSPORT[leg.mode];
      const a = j.stops.find((s) => s.id === leg.fromId)!;
      const b = j.stops.find((s) => s.id === leg.toId)!;
      const A: [number, number] = [a.place.lng, a.place.lat];
      const B: [number, number] = [b.place.lng, b.place.lat];
      if (leg.route?.source !== "illustrative" || !wantsRoadRoute(leg.mode, A, B) || get().routing[leg.id]) continue;
      set((s) => ({ routing: { ...s.routing, [leg.id]: "loading" } }));
      api
        .route(meta.roadProfile!, A, B)
        .then(({ route }) => {
          const cur = get().journey;
          const idx = cur?.legs.findIndex((l) => l.id === leg.id && l.mode === leg.mode) ?? -1;
          if (!cur || idx < 0) return;
          const { [leg.id]: _drop, ...rest } = get().routing;
          if (!route) {
            set({ routing: { ...rest, [leg.id]: "failed" } });
            return;
          }
          const nl = [...cur.legs];
          nl[idx] = { ...nl[idx], route };
          set((s) => ({ journey: { ...cur, legs: nl }, routing: rest, version: s.version + 1 }));
        })
        .catch(() => set((s) => ({ routing: { ...s.routing, [leg.id]: "failed" } })));
    }
  };

  const edit = (fn: (j: Journey) => Journey, reroute = false) => {
    const j = get().journey;
    if (!j) return;
    set((s) => ({ journey: fn(j), version: s.version + 1 }));
    if (reroute) resolveRoutes();
  };

  return {
    journey: null,
    version: 0,
    save: "idle",
    routing: {},
    selectedStop: null,
    load: (j) => {
      set({ journey: j, version: 0, save: "idle", routing: {}, selectedStop: null });
      resolveRoutes();
    },
    setTitle: (title) => edit((j) => ({ ...j, title })),
    setYear: (year) => edit((j) => ({ ...j, year })),
    addStop: (place) =>
      edit((j) => {
        const stop: Stop = { id: uid(), place, kind: "stay", photos: [], showMemory: true };
        const stops = [...j.stops, stop];
        return { ...j, stops, legs: syncLegs(stops, j.legs) };
      }, true),
    removeStop: (id) =>
      edit((j) => {
        const stops = j.stops.filter((s) => s.id !== id);
        return { ...j, stops, legs: syncLegs(stops, j.legs) };
      }, true),
    moveStop: (from, to) =>
      edit((j) => {
        const stops = [...j.stops];
        const [m] = stops.splice(from, 1);
        stops.splice(to, 0, m);
        return { ...j, stops, legs: syncLegs(stops, j.legs) };
      }, true),
    updateStop: (id, patch) =>
      edit((j) => {
        const stops = j.stops.map((s) => (s.id === id ? { ...s, ...patch } : s));
        const datesChanged = "arrival" in patch || "departure" in patch;
        return { ...j, stops, year: datesChanged ? inferYear(stops, j.year) : j.year };
      }),
    setLegMode: (legId, mode, customLabel) =>
      edit(
        (j) => ({
          ...j,
          legs: j.legs.map((l) => (l.id === legId ? { ...l, mode, customLabel, route: l.mode === mode ? l.route : undefined } : l)),
        }),
        true,
      ),
    setLegDuration: (legId, sec) =>
      edit((j) => ({ ...j, legs: j.legs.map((l) => (l.id === legId ? { ...l, durationSec: sec } : l)) })),
    updateSettings: (patch) => edit((j) => ({ ...j, settings: { ...j.settings, ...patch } })),
    applyPreset: (id) => edit((j) => ({ ...j, settings: applyPreset(j.settings, id) })),
    selectStop: (id) => set({ selectedStop: id }),
    setSave: (save, saveError) => set({ save, saveError }),
  };
});
