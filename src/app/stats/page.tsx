"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Loader2 } from "lucide-react";
import { useJourneys } from "@/store/data";
import { computeStats, formatKm, type CountEntry } from "@/lib/stats";
import { flagEmoji } from "@/lib/geo/countries";
import { TRANSPORT } from "@/lib/transport";
import { formatDate } from "@/lib/engine/timeline";
import type { TransportMode } from "@/lib/types";
import { StatTile } from "@/components/JourneyCard";
import { MODE_ICON } from "@/components/TimelineEditor";

function BarList({ items, max = 8, unit }: { items: { key: string; label: React.ReactNode; value: number; display?: string }[]; max?: number; unit?: string }) {
  const top = items.slice(0, max);
  const peak = Math.max(1, ...top.map((i) => i.value));
  if (!top.length) return <p className="text-sm text-ink/40">Nothing yet.</p>;
  return (
    <ul className="space-y-2.5">
      {top.map((i, k) => (
        <li key={i.key}>
          <div className="mb-1 flex items-center justify-between text-sm">
            <span className="flex min-w-0 items-center gap-2 truncate text-ink/80">{i.label}</span>
            <span className="shrink-0 tabular-nums text-muted">{i.display ?? i.value.toLocaleString("en-US")}{unit ? ` ${unit}` : ""}</span>
          </div>
          <div className="h-1.5 rounded-full bg-ink/[0.06]">
            <motion.div className="h-full rounded-full bg-brand" initial={{ width: 0 }} animate={{ width: `${(i.value / peak) * 100}%` }} transition={{ delay: k * 0.04, duration: 0.6, ease: "easeOut" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, children, className = "" }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-white p-5 ${className}`}>
      <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink/40">{title}</h2>
      {children}
    </section>
  );
}

const placeItems = (list: CountEntry[]) => list.map((c) => ({ key: c.key, label: <><span>{flagEmoji(c.countryCode)}</span><span className="truncate">{c.label}</span></>, value: c.count }));

export default function StatsPage() {
  const { journeys, loaded } = useJourneys();
  const [year, setYear] = useState<number | "all">("all");
  const years = useMemo(() => [...new Set(journeys.map((j) => j.year))].sort((a, b) => b - a), [journeys]);
  const filtered = useMemo(() => (year === "all" ? journeys : journeys.filter((j) => j.year === year)), [journeys, year]);
  const s = useMemo(() => computeStats(filtered), [filtered]);
  const all = useMemo(() => computeStats(journeys), [journeys]);
  const modes = (Object.entries(s.modeCounts) as [TransportMode, number][]).sort((a, b) => b[1] - a[1]);
  const peakYearKm = Math.max(1, ...all.byYear.map((y) => y.distanceKm));

  if (!loaded) return <div className="grid min-h-dvh place-items-center text-ink/40"><Loader2 className="size-5 animate-spin" /></div>;

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-12">
      <h1 className="font-semibold tracking-tight text-4xl">Travel statistics</h1>
      <p className="mt-1 text-sm text-muted">These numbers come from your itineraries. A layover counts as a visit only if you mark it as visited.</p>

      <div className="mt-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by year">
        {(["all", ...years] as const).map((y) => (
          <button key={y} role="tab" aria-selected={year === y} onClick={() => setYear(y)} className={`rounded-full px-4 py-1.5 text-sm transition ${year === y ? "bg-brand text-white" : "bg-ink/[0.035] text-muted hover:text-ink"}`}>
            {y === "all" ? "All time" : y}
          </button>
        ))}
      </div>

      {journeys.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-line p-10 text-center text-sm text-muted">
          No journeys yet. <Link href="/journeys/new" className="text-brand hover:underline">Create one</Link> to see your statistics.
        </div>
      ) : (
        <>
          <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Countries" value={s.countries} accent />
            <StatTile label="Cities" value={s.cities} />
            <StatTile label="Continents" value={s.continents} sub={s.continentList.join(" · ") || undefined} />
            <StatTile label="Distance" value={formatKm(s.distanceKm)} sub={`${(s.distanceKm / 40075).toFixed(2)}× Earth’s circumference`} />
            <StatTile label="Trips" value={s.trips} sub={`${s.internationalTrips} international`} />
            <StatTile label="Flights" value={s.flights} />
            <StatTile label="Days traveling" value={s.travelDays ?? "—"} sub={s.travelDays == null ? "Add dates to track" : undefined} />
            <StatTile label="Favorite transport" value={s.favoriteMode ? TRANSPORT[s.favoriteMode].label : "—"} />
          </div>

          <div className="mt-6 grid gap-4 lg:grid-cols-3">
            <Card title="Most visited countries"><BarList items={placeItems(s.topCountries)} unit="visits" /></Card>
            <Card title="Most visited cities"><BarList items={placeItems(s.topCities)} unit="visits" /></Card>
            <Card title="How you traveled">
              <BarList
                items={modes.map(([m, n]) => {
                  const I = MODE_ICON[m];
                  return { key: m, label: <><I className="size-4 text-brand" /> {TRANSPORT[m].label}</>, value: n, display: `${n} · ${formatKm(s.modeDistance[m] ?? 0)}` };
                })}
              />
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Distance by year" className="lg:col-span-2">
              <div className="flex h-48 items-end gap-3">
                {all.byYear.map((y, i) => (
                  <button key={y.year} onClick={() => setYear(y.year)} className="group flex h-full flex-1 flex-col items-center justify-end gap-2" aria-label={`${y.year}: ${formatKm(y.distanceKm)}`}>
                    <span className="text-[11px] tabular-nums text-white/0 transition group-hover:text-ink/80">{formatKm(y.distanceKm)}</span>
                    <motion.div
                      className={`w-full max-w-16 rounded-t-lg ${year === y.year ? "bg-brand" : "bg-ink/10 group-hover:bg-ink/20"}`}
                      initial={{ height: 0 }}
                      animate={{ height: `${Math.max(3, (y.distanceKm / peakYearKm) * 100)}%` }}
                      transition={{ delay: i * 0.05, duration: 0.6 }}
                    />
                    <span className={`text-xs ${year === y.year ? "text-brand" : "text-muted"}`}>{y.year}</span>
                  </button>
                ))}
              </div>
            </Card>
            <Card title="Highlights">
              <dl className="space-y-4 text-sm">
                {s.longestLeg && (
                  <div><dt className="text-ink/40">Longest leg</dt><dd className="mt-0.5 text-ink">{s.longestLeg.from} → {s.longestLeg.to} <span className="text-muted">· {formatKm(s.longestLeg.km)} by {TRANSPORT[s.longestLeg.mode].label.toLowerCase()}</span></dd></div>
                )}
                {s.longestJourney && (
                  <div><dt className="text-ink/40">Longest journey</dt><dd className="mt-0.5"><Link className="text-ink hover:text-brand" href={`/journeys/${s.longestJourney.id}`}>{s.longestJourney.title}</Link> <span className="text-muted">· {formatKm(s.longestJourney.km)}</span></dd></div>
                )}
                {s.firstTrip && (
                  <div><dt className="text-ink/40">First registered trip</dt><dd className="mt-0.5"><Link className="text-ink hover:text-brand" href={`/journeys/${s.firstTrip.id}`}>{s.firstTrip.title}</Link> <span className="text-muted">· {formatDate(s.firstTrip.date)}</span></dd></div>
                )}
                {s.latestTrip && (
                  <div><dt className="text-ink/40">Most recent trip</dt><dd className="mt-0.5"><Link className="text-ink hover:text-brand" href={`/journeys/${s.latestTrip.id}`}>{s.latestTrip.title}</Link> <span className="text-muted">· {formatDate(s.latestTrip.date)}</span></dd></div>
                )}
              </dl>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
