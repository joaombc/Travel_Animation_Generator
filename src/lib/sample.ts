import type { Journey, Leg, Stop, TransportMode } from "./types.ts";
import { findBuiltin } from "./geo/places.ts";
import { localRoute } from "./transport.ts";
import { DEFAULT_SETTINGS, applyPreset } from "./engine/presets.ts";

type StopSpec = [name: string, arrival?: string, departure?: string, kind?: Stop["kind"], notes?: string];

function make(
  id: string,
  title: string,
  year: number,
  specs: StopSpec[],
  modes: TransportMode[],
  preset: Journey["settings"]["preset"] = "cinematic",
): Journey {
  const stops: Stop[] = specs.map(([name, arrival, departure, kind, notes], i) => ({
    id: `${id}-s${i}`,
    place: findBuiltin(name),
    arrival,
    departure,
    kind: kind ?? "stay",
    notes,
    photos: [],
    showMemory: true,
  }));
  const legs: Leg[] = stops.slice(0, -1).map((s, i) => {
    const t = stops[i + 1];
    const mode = modes[i] ?? "plane";
    return {
      id: `${id}-l${i}`,
      fromId: s.id,
      toId: t.id,
      mode,
      route: localRoute(mode, [s.place.lng, s.place.lat], [t.place.lng, t.place.lat]),
    };
  });
  const now = `${year}-12-01T00:00:00.000Z`;
  return { id, title, year, stops, legs, settings: applyPreset(DEFAULT_SETTINGS, preset), createdAt: now, updatedAt: now };
}

/** The reference itinerary from the product brief plus two more trips for stats/recap demos. */
export function sampleJourneys(): Journey[] {
  return [
    make(
      "sample-asia-2026",
      "Brazil to the Far East",
      2026,
      [
        ["Brasília", "2026-03-02", "2026-03-04", "stay", "Where it all started."],
        ["Rio de Janeiro", "2026-03-04", "2026-03-08"],
        ["Houston", "2026-03-09", "2026-03-11"],
        ["Tokyo", "2026-03-12", "2026-03-20", "stay", "Cherry blossoms just starting in Ueno."],
        ["Hong Kong", "2026-03-20", "2026-03-24"],
        ["Macau", "2026-03-24", "2026-03-26"],
      ],
      ["plane", "plane", "plane", "plane", "ship"],
    ),
    make(
      "sample-europe-2026",
      "Summer in Europe",
      2026,
      [
        ["Lisbon", "2026-07-03", "2026-07-07"],
        ["Porto", "2026-07-07", "2026-07-09"],
        ["Madrid", "2026-07-10", "2026-07-12"],
        ["Barcelona", "2026-07-12", "2026-07-15"],
        ["Paris", "2026-07-15", "2026-07-19"],
      ],
      ["train", "plane", "train", "plane"],
    ),
    make(
      "sample-andes-2025",
      "Andes road trip",
      2025,
      [
        ["Lima", "2025-09-05", "2025-09-07"],
        ["Cusco", "2025-09-07", "2025-09-12"],
        ["Santiago", "2025-09-13", "2025-09-17"],
        ["Buenos Aires", "2025-09-17", "2025-09-22"],
      ],
      ["plane", "plane", "bus"],
      "documentary",
    ),
  ];
}
