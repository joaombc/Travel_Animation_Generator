"use client";
import Link from "next/link";
import { use, useEffect, useMemo, useState } from "react";
import { Compass, Images, Loader2, Map as MapIcon, Play } from "lucide-react";
import { api } from "@/lib/api";
import type { Journey } from "@/lib/types";
import { MapStage } from "@/components/MapStage";
import { PhotoViewer, journeyPhotos } from "@/components/PhotoViewer";
import { computeStats, formatKm } from "@/lib/stats";
import type { BuildOptions } from "@/lib/engine/timeline";

export default function SharedJourney({ params }: { params: Promise<{ shareId: string }> }) {
  const { shareId } = use(params);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"edit" | "play">("play");

  useEffect(() => {
    api.shared(shareId).then((r) => setJourney(r.journey)).catch((e) => setError(e.message));
  }, [shareId]);

  const journeys = useMemo(() => (journey ? [journey] : []), [journey]);
  const stats = useMemo(() => (journey ? computeStats([journey]) : null), [journey]);
  const photos = useMemo(() => (journey ? journeyPhotos(journey) : []), [journey]);
  const [view, setView] = useState<number | null>(null);
  const build = useMemo<BuildOptions>(() => ({ title: journey?.title, subtitle: journey ? String(journey.year) : "", stats, outroText: journey?.title }), [journey, stats]);

  if (error) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-ink/80">{error}</p>
          <Link href="/" className="btn-primary mt-5">Make your own</Link>
        </div>
      </div>
    );
  }
  if (!journey) return <div className="grid min-h-dvh place-items-center text-ink/40"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="relative h-dvh">
      <MapStage journeys={journeys} settings={journey.settings} build={build} mode={mode} onExit={() => setMode("edit")} />
      <header className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-3 p-4">
        <div className="glass pointer-events-auto rounded-lg px-4 py-3">
          <h1 className="font-semibold tracking-tight text-lg leading-tight">{journey.title}</h1>
          {stats && <p className="text-xs text-muted">{journey.year} · {journey.stops.length} stops · {stats.countries} countries · {formatKm(stats.distanceKm)}</p>}
        </div>
        <div className="pointer-events-auto flex gap-2">
          {mode === "edit" ? (
            <button className="btn-primary" onClick={() => setMode("play")}><Play className="size-4" fill="currentColor" /> Watch</button>
          ) : (
            <button className="btn-ghost glass" onClick={() => setMode("edit")}><MapIcon className="size-4" /> Explore map</button>
          )}
          {photos.length > 0 && <button className="btn-ghost glass" onClick={() => setView(0)}><Images className="size-4" /> Photos ({photos.length})</button>}
          <Link href="/" className="btn-ghost glass hidden sm:inline-flex"><Compass className="size-4 text-brand" /> Make yours</Link>
        </div>
      </header>
      <PhotoViewer photos={photos} index={view} onClose={() => setView(null)} />
    </div>
  );
}
