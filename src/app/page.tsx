"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { BarChart3, ChevronRight, Film, Loader2, Plus, Sparkles, Wand2 } from "lucide-react";
import { useJourneys, useData } from "@/store/data";
import { api } from "@/lib/api";
import { computeStats, formatKm, journeyStartDate } from "@/lib/stats";
import { formatDate } from "@/lib/engine/timeline";
import type { Journey } from "@/lib/types";
import { Avatar, JourneyFeedItem, displayName } from "@/components/JourneyCard";

const MONTHS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

/** Months of `year` in which at least one stop has an arrival or departure date. */
function travelMonths(journeys: Journey[], year: number) {
  const set = new Set<number>();
  for (const j of journeys)
    for (const s of j.stops)
      for (const d of [s.arrival, s.departure])
        if (d && Number(d.slice(0, 4)) === year) set.add(Number(d.slice(5, 7)) - 1);
  return set;
}

function RowLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex items-center justify-between border-t border-line px-5 py-4 text-[15px] hover:text-brand">
      {children}
      <ChevronRight className="size-5 text-ink/60" />
    </Link>
  );
}

function SideCard({ icon, title, children, link }: { icon: React.ReactNode; title: string; children: React.ReactNode; link?: [string, string] }) {
  return (
    <div className="flex gap-4 border-b border-line py-6 first:pt-0">
      <span className="grid size-12 shrink-0 place-items-center rounded-full border border-line bg-white text-ink">{icon}</span>
      <div className="min-w-0">
        <h3 className="text-[17px] font-semibold">{title}</h3>
        <div className="mt-1.5 text-[13px] leading-snug text-ink/80">{children}</div>
        {link && <Link href={link[0]} className="mt-3 inline-block text-sm font-semibold text-brand hover:underline">{link[1]}</Link>}
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { journeys, loaded, error, user } = useJourneys();
  const [seeding, setSeeding] = useState(false);
  const stats = useMemo(() => computeStats(journeys), [journeys]);
  const years = [...new Set(journeys.map((j) => j.year))].sort((a, b) => b - a);
  const latestYear = years[0] ?? new Date().getFullYear();
  const yearStats = useMemo(() => computeStats(journeys.filter((j) => j.year === latestYear)), [journeys, latestYear]);
  const months = useMemo(() => travelMonths(journeys, latestYear), [journeys, latestYear]);
  const feed = useMemo(() => [...journeys].sort((a, b) => journeyStartDate(b).localeCompare(journeyStartDate(a)) || b.updatedAt.localeCompare(a.updatedAt)), [journeys]);
  const latest = feed[0];

  const seed = async () => {
    setSeeding(true);
    try {
      await api.createSamples();
      await useData.getState().refresh();
    } finally {
      setSeeding(false);
    }
  };
  const duplicate = async (id: string) => {
    const { journey } = await api.duplicateJourney(id);
    useData.getState().upsert(journey);
  };
  const remove = async (j: Journey) => {
    if (!confirm(`Delete “${j.title}”? You can’t undo this.`)) return;
    await api.deleteJourney(j.id);
    useData.getState().remove(j.id);
  };

  return (
    <div className="mx-auto grid max-w-[1240px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[300px_minmax(0,1fr)_290px]">
      {/* Profile column */}
      <aside className="order-2 space-y-4 lg:order-none lg:sticky lg:top-[84px] lg:self-start">
        <div className="card overflow-hidden">
          <div className="flex flex-col items-center px-5 pt-6 text-center">
            <Avatar user={user} size={64} />
            <h1 className="mt-3 text-2xl font-semibold leading-tight">{displayName(user)}</h1>
            {user?.isGuest !== false && <Link href="/settings" className="mt-1 text-xs font-semibold text-brand hover:underline">Create an account</Link>}
          </div>
          <div className="mt-5 grid grid-cols-3 px-3 text-center">
            {([["Journeys", journeys.length], ["Countries", stats.countries], ["Cities", stats.cities]] as const).map(([label, v], i) => (
              <div key={label} className={i ? "border-l border-line" : ""}>
                <div className="text-xs text-muted">{label}</div>
                <div className="text-xl">{v}</div>
              </div>
            ))}
          </div>
          <div className="mx-5 mt-5 border-t border-line py-4">
            <div className="text-xs text-muted">Latest journey</div>
            {latest ? (
              <Link href={`/journeys/${latest.id}`} className="mt-1 block truncate text-sm hover:text-brand">
                <b className="font-semibold">{latest.title}</b>
                {latest.stops.some((s) => s.arrival) && ` • ${formatDate(journeyStartDate(latest))}`}
              </Link>
            ) : <div className="mt-1 text-sm">None yet</div>}
          </div>
          <div className="mx-5 border-t border-line py-4">
            <div className="text-xs text-muted">Your {latestYear} on the road</div>
            <div className="mt-2.5 grid grid-cols-12 gap-1">
              {MONTHS.map((m, i) => (
                <div key={i} className="flex flex-col items-center gap-1">
                  <span className="text-[10px] text-muted">{m}</span>
                  <span className={`size-4 rounded-full ${months.has(i) ? "bg-brand" : "bg-ink/[0.07]"}`} title={months.has(i) ? "Traveled" : "No travel"} />
                </div>
              ))}
            </div>
            <div className="mt-2 text-xs text-muted">{months.size} {months.size === 1 ? "month" : "months"} with travel</div>
          </div>
          <RowLink href="/stats">Your statistics</RowLink>
        </div>
        <div className="card">
          <div className="px-5 py-4">
            <div className="text-xs text-muted">All time</div>
            <div className="mt-1 text-2xl font-light tabular-nums">{formatKm(stats.distanceKm)}</div>
            <div className="text-xs text-muted">{(stats.distanceKm / 40075).toFixed(1)}× around the Earth · {stats.flights} flights</div>
          </div>
          <RowLink href="/journeys">All journeys</RowLink>
        </div>
      </aside>

      {/* Feed */}
      <section className="min-w-0 space-y-4">
        {error && <div className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
        <div className="card flex items-center gap-5 p-5">
          <span className="grid size-16 shrink-0 place-items-center rounded-full border-2 border-brand/20 text-brand"><Film className="size-7" /></span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold">Your {latestYear} recap is ready</h2>
            <p className="mt-1 text-sm text-ink/80">{yearStats.cities} cities, {yearStats.countries} countries and {formatKm(yearStats.distanceKm)} in one video.</p>
            <Link href="/recap" className="btn-primary mt-3 h-8 px-3 text-[13px]">Watch the recap</Link>
          </div>
        </div>

        {!loaded ? (
          <div className="flex justify-center py-12 text-muted"><Loader2 className="size-5 animate-spin" /></div>
        ) : feed.length === 0 ? (
          <div className="card p-10 text-center">
            <h2 className="text-2xl font-semibold">No journeys yet</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-muted">Create a journey, or load three sample trips: Brasília to Macau, a summer in Europe and a road trip through the Andes.</p>
            <div className="mt-5 flex justify-center gap-3">
              <Link href="/journeys/new" className="btn-primary"><Plus className="size-4" /> New journey</Link>
              <button className="btn-ghost" onClick={seed} disabled={seeding}>{seeding ? <Loader2 className="size-4 animate-spin" /> : <Wand2 className="size-4" />} Load sample journeys</button>
            </div>
          </div>
        ) : (
          feed.map((j) => <JourneyFeedItem key={j.id} journey={j} user={user} onDuplicate={() => duplicate(j.id)} onDelete={() => remove(j)} />)
        )}
      </section>

      {/* Right column */}
      <aside className="hidden lg:block lg:sticky lg:top-[84px] lg:self-start">
        <SideCard icon={<Sparkles className="size-5" />} title="Annual recap" link={["/recap", "Open your recap"]}>
          Play every {latestYear} trip in one video, then compare the year with the ones before it.
        </SideCard>
        <SideCard icon={<BarChart3 className="size-5" />} title="Statistics" link={["/stats", "View statistics"]}>
          {stats.continents} continents, {stats.internationalTrips} international trips{stats.favoriteMode ? ` and mostly by ${stats.favoriteMode}` : ""}.
        </SideCard>
        {journeys.length > 0 && journeys.length < 3 && (
          <SideCard icon={<Wand2 className="size-5" />} title="Sample trips" >
            <button className="font-semibold text-brand hover:underline" onClick={seed} disabled={seeding}>Load three sample journeys</button> to see more styles of trip.
          </SideCard>
        )}
        <div className="mt-6 flex flex-wrap gap-x-4 gap-y-2 text-xs text-ink/80">
          <Link href="/settings" className="hover:underline">Account</Link>
          <Link href="/settings" className="hover:underline">Data sources</Link>
          <Link href="/journeys/new" className="hover:underline">New journey</Link>
          <Link href="/recap" className="hover:underline">Export a video</Link>
        </div>
      </aside>
    </div>
  );
}
