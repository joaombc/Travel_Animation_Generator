"use client";
import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Check, CloudOff, Film, Loader2, Map as MapIcon, Palette, Play, Share2 } from "lucide-react";
import { api } from "@/lib/api";
import { useEditor } from "@/store/editor";
import { useData } from "@/store/data";
import { MapStage, type MapStageHandle } from "@/components/MapStage";
import { TimelineEditor } from "@/components/TimelineEditor";
import { StylePanel } from "@/components/StylePanel";
import { ExportDialog } from "@/components/ExportDialog";
import { ShareDialog } from "@/components/ShareDialog";
import { computeStats, formatKm } from "@/lib/stats";
import type { Aspect } from "@/lib/render/exporter";
import { buildTimeline, type BuildOptions } from "@/lib/engine/timeline";

export default function Studio({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { journey, version, save, saveError, load, setTitle, setYear, updateSettings, applyPreset, selectStop, setSave } = useEditor();
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<"itinerary" | "style">("itinerary");
  const [mode, setMode] = useState<"edit" | "play">("edit");
  const [aspect, setAspect] = useState<Aspect | "fill">("fill");
  const [exportOpen, setExportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const stage = useRef<MapStageHandle>(null);

  useEffect(() => {
    let alive = true;
    api
      .journey(id)
      .then(({ journey }) => alive && load(journey))
      .catch((e) => alive && setLoadError(e.message));
    return () => {
      alive = false;
    };
  }, [id, load]);

  // Debounced autosave.
  useEffect(() => {
    if (!journey || version === 0) return;
    setSave("saving");
    const t = setTimeout(() => {
      const j = useEditor.getState().journey!;
      api
        .saveJourney(j)
        .then(({ journey: saved }) => {
          useData.getState().upsert(saved);
          if (useEditor.getState().version === version) setSave("saved");
        })
        .catch((e) => setSave("error", e.message));
    }, 700);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  // Warn before leaving with unsaved changes.
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().save === "saving") e.preventDefault();
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, []);

  const journeys = useMemo(() => (journey ? [journey] : []), [journey]);
  const stats = useMemo(() => (journey ? computeStats([journey]) : null), [journey]);
  const build = useMemo<BuildOptions>(
    () => ({ title: journey?.title, subtitle: journey ? `${journey.year}` : "", stats, outroText: journey?.title }),
    [journey?.title, journey?.year, stats, journey],
  );

  const modes = useMemo(() => [...new Set(journey?.legs.map((l) => l.mode) ?? [])], [journey?.legs]);
  const durationMs = useMemo(() => (journey ? buildTimeline([journey], journey.settings, { width: 960, height: 540 }, build).duration : 0), [journey, build]);

  if (loadError) {
    return (
      <div className="grid min-h-dvh place-items-center p-6 text-center">
        <div>
          <p className="text-ink/80">{loadError}</p>
          <Link href="/journeys" className="btn-ghost mt-4">Back to journeys</Link>
        </div>
      </div>
    );
  }
  if (!journey || journey.id !== id) {
    return (
      <div className="grid min-h-dvh place-items-center text-sm text-muted">
        <span className="flex items-center gap-3"><Loader2 className="size-4 animate-spin" /> Opening studio…</span>
      </div>
    );
  }

  const canPlay = journey.stops.length >= 2;
  const playing = mode === "play";

  return (
    <div className="flex h-dvh flex-col-reverse md:flex-row">
      <AnimatePresence initial={false}>
        {!playing && (
          <motion.aside
            initial={{ x: -40, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: -40, opacity: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 38 }}
            className="relative z-10 flex h-[55dvh] w-full shrink-0 flex-col border-t border-line bg-panel md:h-full md:w-[400px] md:border-r md:border-t-0"
          >
            <header className="space-y-3 border-b border-line p-4">
              <div className="flex items-center gap-2">
                <Link href="/journeys" className="rounded-full p-1.5 text-muted hover:bg-ink/[0.07] hover:text-ink" aria-label="Back to journeys"><ArrowLeft className="size-4" /></Link>
                <input
                  value={journey.title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent font-semibold tracking-tight text-xl text-ink outline-none placeholder:text-ink/40"
                  placeholder="Name your journey"
                  maxLength={120}
                  aria-label="Journey title"
                />
                <span className="flex items-center gap-1 text-[11px] text-ink/40" aria-live="polite">
                  {save === "saving" && <><Loader2 className="size-3 animate-spin" /> Saving</>}
                  {save === "saved" && <><Check className="size-3 text-emerald-400" /> Saved</>}
                  {save === "error" && <span className="flex items-center gap-1 text-red-300" title={saveError}><CloudOff className="size-3" /> Not saved</span>}
                </span>
              </div>
              <div className="flex items-center gap-2 text-xs text-muted">
                <label className="flex items-center gap-1.5">
                  Year
                  <input type="number" min={1950} max={2100} value={journey.year} onChange={(e) => setYear(Number(e.target.value) || journey.year)} className="w-16 rounded-md bg-ink/[0.035] px-1.5 py-0.5 text-ink outline-none" />
                </label>
                {stats && journey.stops.length > 1 && (
                  <span className="truncate">· {journey.stops.length} stops · {formatKm(stats.distanceKm)} · {stats.countries} {stats.countries === 1 ? "country" : "countries"}</span>
                )}
              </div>
              <div className="flex gap-1 rounded-xl bg-ink/[0.035] p-1" role="tablist">
                {([["itinerary", "Itinerary", MapIcon], ["style", "Style", Palette]] as const).map(([k, label, Icon]) => (
                  <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs transition ${tab === k ? "bg-ink/[0.07] text-ink" : "text-muted hover:text-ink"}`}>
                    <Icon className="size-3.5" /> {label}
                  </button>
                ))}
              </div>
            </header>
            <div className="scroll-thin flex-1 overflow-y-auto p-4">
              {tab === "itinerary" ? (
                <TimelineEditor onFocus={(s) => stage.current?.flyTo([s.place.lng, s.place.lat], 5)} />
              ) : (
                <StylePanel settings={journey.settings} onChange={updateSettings} onPreset={applyPreset} modes={modes} durationMs={durationMs} />
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      <section className="relative min-h-0 flex-1">
        <MapStage
          ref={stage}
          journeys={journeys}
          settings={journey.settings}
          build={build}
          mode={mode}
          aspect={aspect}
          autoPlay
          onExit={() => setMode("edit")}
          onStopClick={(sid) => {
            setTab("itinerary");
            selectStop(sid);
          }}
        />
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-end gap-2 p-3 md:p-4">
          {playing && (
            <div className="glass pointer-events-auto mr-auto flex gap-0.5 rounded-full p-1 text-xs">
              {(["fill", "16:9", "9:16", "1:1"] as const).map((a) => (
                <button key={a} onClick={() => setAspect(a)} className={`rounded-full px-3 py-1 transition ${aspect === a ? "bg-ink/10 text-ink" : "text-muted hover:text-ink"}`}>
                  {a === "fill" ? "Fill" : a}
                </button>
              ))}
            </div>
          )}
          <button className="btn-ghost glass pointer-events-auto" onClick={() => setShareOpen(true)}>
            <Share2 className="size-4" /> <span className="hidden sm:inline">Share</span>
          </button>
          <button className="btn-ghost glass pointer-events-auto" disabled={!canPlay} onClick={() => setExportOpen(true)}>
            <Film className="size-4" /> <span className="hidden sm:inline">Export</span>
          </button>
          {!playing && (
            <button className="btn-primary pointer-events-auto shadow-[0_10px_40px_-10px_#f5c46b]" disabled={!canPlay} onClick={() => setMode("play")} title={canPlay ? "Play animation" : "Add at least two destinations"}>
              <Play className="size-4" fill="currentColor" /> Play
            </button>
          )}
        </div>
      </section>

      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} journeys={journeys} settings={journey.settings} build={build} title={journey.title} />
      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        journey={journey}
        onUpdated={(j) => {
          useEditor.setState((s) => ({ journey: s.journey ? { ...s.journey, shareId: j.shareId, isPublic: j.isPublic } : s.journey }));
          useData.getState().upsert(j);
        }}
      />
    </div>
  );
}
