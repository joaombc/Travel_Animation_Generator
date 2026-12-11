"use client";
import Link from "next/link";
import { useState } from "react";
import { Loader2, Plus, Wand2 } from "lucide-react";
import { useJourneys, useData } from "@/store/data";
import { api } from "@/lib/api";
import { JourneyCard } from "@/components/JourneyCard";
import { computeStats, formatKm } from "@/lib/stats";

export default function Journeys() {
  const { journeys, loaded } = useJourneys();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const years = [...new Set(journeys.map((j) => j.year))].sort((a, b) => b - a);

  const act = async (fn: () => Promise<unknown>) => {
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Something went wrong");
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-semibold tracking-tight text-4xl">My journeys</h1>
          <p className="mt-1 text-sm text-muted">{journeys.length} journeys, newest year first.</p>
        </div>
        <div className="flex gap-2">
          {loaded && journeys.length === 0 && (
            <button className="btn-ghost" disabled={busy} onClick={() => { setBusy(true); act(async () => { await api.createSamples(); await useData.getState().refresh(); }).finally(() => setBusy(false)); }}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Load samples
            </button>
          )}
          <Link href="/journeys/new" className="btn-primary"><Plus className="size-4" /> New journey</Link>
        </div>
      </div>
      {err && <p className="mt-4 text-sm text-red-300">{err}</p>}
      {!loaded && <div className="mt-12 flex justify-center text-ink/40"><Loader2 className="size-5 animate-spin" /></div>}
      {years.map((y) => {
        const list = journeys.filter((j) => j.year === y);
        const s = computeStats(list);
        return (
          <section key={y} className="mt-10">
            <div className="mb-4 flex items-baseline gap-3 border-b border-line pb-3">
              <h2 className="font-semibold tracking-tight text-3xl text-ink">{y}</h2>
              <span className="text-xs text-ink/40">{list.length} {list.length === 1 ? "trip" : "trips"} · {s.countries} countries · {formatKm(s.distanceKm)}</span>
              <Link href={`/recap?year=${y}`} className="ml-auto text-xs text-brand hover:underline">{y} recap →</Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {list.map((j, i) => (
                <JourneyCard
                  key={j.id}
                  journey={j}
                  index={i}
                  onDuplicate={() => act(async () => useData.getState().upsert((await api.duplicateJourney(j.id)).journey))}
                  onDelete={() => {
                    if (!window.confirm(`Delete “${j.title}”? This cannot be undone.`)) return;
                    void act(async () => { await api.deleteJourney(j.id); useData.getState().remove(j.id); });
                  }}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
