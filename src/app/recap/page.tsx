"use client";
import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowDownRight, ArrowUpRight, Film, Loader2, Palette, Sparkles, X } from "lucide-react";
import { AnimatePresence, motion } from "framer-motion";
import { useJourneys } from "@/store/data";
import { computeStats, formatKm, journeyStartDate, type TravelStats } from "@/lib/stats";
import { DEFAULT_SETTINGS, applyPreset, withDefaults } from "@/lib/engine/presets";
import type { AnimationSettings, PresetId } from "@/lib/types";
import { buildTimeline, type BuildOptions } from "@/lib/engine/timeline";
import type { Aspect } from "@/lib/render/exporter";
import { MapStage } from "@/components/MapStage";
import { StylePanel } from "@/components/StylePanel";
import { ExportDialog } from "@/components/ExportDialog";

const KEY = "wayline:recap-settings";

function useRecapSettings(): [AnimationSettings, (p: Partial<AnimationSettings>) => void, (id: PresetId) => void] {
  const [s, setS] = useState<AnimationSettings>(() => withDefaults({ ...DEFAULT_SETTINGS, showStats: true }));
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) setS(withDefaults(JSON.parse(raw)));
    } catch { /* ignore corrupt settings */ }
  }, []);
  const save = (next: AnimationSettings) => {
    setS(next);
    localStorage.setItem(KEY, JSON.stringify(next));
  };
  return [s, (p) => save({ ...s, ...p }), (id) => save(applyPreset(s, id))];
}

const ROWS: [keyof TravelStats, string, (v: number) => string][] = [
  ["cities", "Cities", String],
  ["countries", "Countries", String],
  ["continents", "Continents", String],
  ["distanceKm", "Distance", (v) => formatKm(v)],
  ["flights", "Flights", String],
  ["trips", "Trips", String],
  ["internationalTrips", "International trips", String],
  ["travelDays", "Days traveling", (v) => String(v ?? "—")],
];

function Recap() {
  const { journeys, loaded } = useJourneys();
  const router = useRouter();
  const params = useSearchParams();
  const years = useMemo(() => [...new Set(journeys.map((j) => j.year))].sort((a, b) => b - a), [journeys]);
  const year = Number(params.get("year")) || years[0] || new Date().getFullYear();
  const [compare, setCompare] = useState<number | null>(null);
  const [settings, patch, preset] = useRecapSettings();
  const [aspect, setAspect] = useState<Aspect | "fill">("16:9");
  const [styleOpen, setStyleOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  const trips = useMemo(
    () => journeys.filter((j) => j.year === year && j.stops.length > 0).sort((a, b) => journeyStartDate(a).localeCompare(journeyStartDate(b))),
    [journeys, year],
  );
  const stats = useMemo(() => computeStats(trips), [trips]);
  const cmpStats = useMemo(() => (compare ? computeStats(journeys.filter((j) => j.year === compare)) : null), [journeys, compare]);
  const build = useMemo<BuildOptions>(
    () => ({ mode: "recap", title: `My ${year} in Travel`, subtitle: "Your year around the world.", stats, outroText: "Where will you go next?", outroSub: `${stats.cities} cities · ${stats.countries} countries · ${formatKm(stats.distanceKm)}` }),
    [year, stats],
  );
  const recapSettings = useMemo(() => ({ ...settings, introTitle: undefined, introSubtitle: undefined }), [settings]);
  const modes = useMemo(() => [...new Set(trips.flatMap((t) => t.legs.map((l) => l.mode)))], [trips]);
  const durationMs = useMemo(() => (styleOpen && trips.length ? buildTimeline(trips, recapSettings, { width: 960, height: 540 }, build).duration : 0), [styleOpen, trips, recapSettings, build]);

  if (!loaded) return <div className="grid min-h-dvh place-items-center text-ink/40"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="mx-auto max-w-7xl px-5 py-8 md:px-10 md:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs uppercase tracking-[0.22em] text-brand"><Sparkles className="size-3.5" /> Annual recap</p>
          <h1 className="mt-2 font-semibold tracking-tight text-4xl md:text-5xl">My {year} in Travel</h1>
          <p className="mt-1 text-sm text-muted">All your {year} trips, played back as one video.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select className="field w-auto" value={year} onChange={(e) => router.replace(`/recap?year=${e.target.value}`)} aria-label="Year">
            {(years.length ? years : [year]).map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
          <button className="btn-ghost" onClick={() => setStyleOpen(true)}><Palette className="size-4" /> Style</button>
          <button className="btn-primary" disabled={trips.length === 0} onClick={() => setExportOpen(true)}><Film className="size-4" /> Export video</button>
        </div>
      </div>

      {trips.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-line p-10 text-center text-sm text-muted">
          You haven’t added any journeys for {year}. <Link href="/journeys/new" className="text-brand hover:underline">Add one</Link>.
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-3">
            <div className="inline-flex gap-0.5 rounded-full bg-ink/[0.035] p-1 text-xs">
              {(["16:9", "9:16", "1:1", "fill"] as const).map((a) => (
                <button key={a} onClick={() => setAspect(a)} className={`rounded-full px-3 py-1 ${aspect === a ? "bg-ink/10 text-ink" : "text-muted"}`}>{a === "fill" ? "Fill" : a}</button>
              ))}
            </div>
            <div className="h-[62dvh] min-h-[380px] overflow-hidden rounded-lg border border-line">
              <MapStage key={year} journeys={trips} settings={recapSettings} build={build} mode="play" aspect={aspect} />
            </div>
          </div>

          <aside className="space-y-4">
            <div className="rounded-lg border border-line bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/40">{year} at a glance</h2>
                <select className="rounded-md bg-ink/[0.035] px-2 py-1 text-xs text-ink/80 outline-none" value={compare ?? ""} onChange={(e) => setCompare(e.target.value ? Number(e.target.value) : null)} aria-label="Compare with year">
                  <option value="">Compare…</option>
                  {years.filter((y) => y !== year).map((y) => <option key={y} value={y}>vs {y}</option>)}
                </select>
              </div>
              <table className="mt-3 w-full text-sm">
                <tbody>
                  {ROWS.map(([k, label, fmt]) => {
                    const v = stats[k] as number;
                    const c = cmpStats ? (cmpStats[k] as number) : null;
                    const delta = c != null && v != null ? v - c : null;
                    return (
                      <tr key={k} className="border-b border-line last:border-0">
                        <td className="py-2 text-muted">{label}</td>
                        <td className="py-2 text-right font-medium tabular-nums text-ink">{fmt(v)}</td>
                        {cmpStats && (
                          <td className="w-24 py-2 text-right text-xs tabular-nums">
                            <span className="text-ink/40">{fmt(c as number)}</span>{" "}
                            {delta != null && delta !== 0 && (
                              <span className={delta > 0 ? "text-emerald-300" : "text-rose-300"}>
                                {delta > 0 ? <ArrowUpRight className="inline size-3" /> : <ArrowDownRight className="inline size-3" />}
                              </span>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="rounded-lg border border-line bg-white p-5">
              <h2 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/40">In this recap</h2>
              <ol className="space-y-2 text-sm">
                {trips.map((t, i) => (
                  <li key={t.id} className="flex items-center gap-3">
                    <span className="grid size-6 place-items-center rounded-full bg-ink/[0.07] text-[11px]">{i + 1}</span>
                    <Link href={`/journeys/${t.id}`} className="min-w-0 flex-1 truncate text-ink/80 hover:text-ink">{t.title}</Link>
                    <span className="text-xs text-ink/40">{t.stops.length} stops</span>
                  </li>
                ))}
              </ol>
            </div>
          </aside>
        </div>
      )}

      <AnimatePresence>
        {styleOpen && (
          <motion.div className="fixed inset-0 z-50 flex justify-end bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setStyleOpen(false)}>
            <motion.div initial={{ x: 40 }} animate={{ x: 0 }} exit={{ x: 40 }} onClick={(e) => e.stopPropagation()} className="scroll-thin h-full w-full max-w-sm overflow-y-auto border-l border-line bg-panel p-5">
              <div className="mb-5 flex items-center justify-between">
                <h2 className="font-semibold tracking-tight text-xl">Recap style</h2>
                <button className="rounded-full p-1.5 hover:bg-ink/[0.07]" onClick={() => setStyleOpen(false)} aria-label="Close"><X className="size-4" /></button>
              </div>
              <StylePanel settings={settings} onChange={patch} onPreset={preset} showIntroFields={false} modes={modes} durationMs={durationMs} />
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
      <ExportDialog open={exportOpen} onClose={() => setExportOpen(false)} journeys={trips} settings={recapSettings} build={build} title={`My ${year} in Travel`} />
    </div>
  );
}

export default function RecapPage() {
  return (
    <Suspense fallback={null}>
      <Recap />
    </Suspense>
  );
}
