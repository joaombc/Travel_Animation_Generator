"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Loader2, Plus, Sparkles, Wand2 } from "lucide-react";
import { useJourneys, useData } from "@/store/data";
import { api } from "@/lib/api";
import { computeStats, formatKm } from "@/lib/stats";
import { JourneyCard, StatTile } from "@/components/JourneyCard";

export default function Dashboard() {
  const { journeys, loaded, error, user } = useJourneys();
  const [seeding, setSeeding] = useState(false);
  const stats = useMemo(() => computeStats(journeys), [journeys]);
  const years = [...new Set(journeys.map((j) => j.year))].sort((a, b) => b - a);
  const latestYear = years[0] ?? new Date().getFullYear();
  const yearStats = useMemo(() => computeStats(journeys.filter((j) => j.year === latestYear)), [journeys, latestYear]);

  const seed = async () => {
    setSeeding(true);
    try {
      await api.createSamples();
      await useData.getState().refresh();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-12">
      <motion.header initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-3xl border border-white/[0.07] bg-[radial-gradient(ellipse_at_top_right,#1b2a4a_0%,#0a0d14_55%)] p-7 md:p-10">
        <div className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-gold/10 blur-3xl" />
        <p className="text-xs uppercase tracking-[0.25em] text-gold">{user?.name ? `Welcome back, ${user.name}` : "Wayline"}</p>
        <h1 className="mt-3 max-w-xl font-display text-4xl leading-tight text-white md:text-5xl">Your travels, told like a film.</h1>
        <p className="mt-3 max-w-lg text-sm text-white/60">Add the places you’ve been, choose how you got there, and watch your journey fly across a living globe — then export it for Reels, TikTok or YouTube.</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/journeys/new" className="btn-primary h-11 px-5"><Plus className="size-4" /> Create a journey</Link>
          <Link href="/recap" className="btn-ghost h-11 px-5"><Sparkles className="size-4 text-gold" /> My {latestYear} recap</Link>
        </div>
      </motion.header>

      {error && <div className="mt-6 rounded-xl border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}

      {!loaded ? (
        <div className="mt-12 flex justify-center text-white/40"><Loader2 className="size-5 animate-spin" /></div>
      ) : journeys.length === 0 ? (
        <div className="mt-8 rounded-3xl border border-dashed border-white/10 p-10 text-center">
          <h2 className="font-display text-2xl">Start your atlas</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-white/55">Create your first journey, or load three sample trips (Brasília → Macau, a European summer and an Andes road trip) to see what Wayline can do.</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link href="/journeys/new" className="btn-primary"><Plus className="size-4" /> New journey</Link>
            <button className="btn-ghost" onClick={seed} disabled={seeding}>{seeding ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Load sample journeys</button>
          </div>
        </div>
      ) : (
        <>
          <section className="mt-8 grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="Countries" value={stats.countries} sub={`${stats.continents} continents`} accent />
            <StatTile label="Cities" value={stats.cities} sub={`${stats.trips} trips`} />
            <StatTile label="Distance" value={formatKm(stats.distanceKm)} sub={`${(stats.distanceKm / 40075).toFixed(1)}× around the Earth`} />
            <StatTile label="Flights" value={stats.flights} sub={stats.favoriteMode ? `Mostly by ${stats.favoriteMode}` : undefined} />
          </section>

          <Link href="/recap" className="group mt-6 flex items-center justify-between overflow-hidden rounded-3xl border border-gold/20 bg-gradient-to-r from-gold/[0.12] via-[#e0873a]/[0.06] to-transparent p-6 transition hover:border-gold/40">
            <div>
              <p className="text-xs uppercase tracking-[0.2em] text-gold">Annual recap</p>
              <h2 className="mt-1 font-display text-2xl">Your {latestYear} in travel is ready</h2>
              <p className="mt-1 text-sm text-white/55">{yearStats.cities} cities · {yearStats.countries} countries · {formatKm(yearStats.distanceKm)} — one cinematic video.</p>
            </div>
            <ArrowRight className="size-6 shrink-0 text-gold transition group-hover:translate-x-1" />
          </Link>

          <section className="mt-10">
            <div className="mb-4 flex items-end justify-between">
              <h2 className="font-display text-2xl">Recent journeys</h2>
              <Link href="/journeys" className="text-sm text-white/50 hover:text-white">See all →</Link>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {[...journeys].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6).map((j, i) => <JourneyCard key={j.id} journey={j} index={i} />)}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
