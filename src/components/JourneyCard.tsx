"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Camera, ChevronDown, Copy, Globe, Pencil, Play, Trash2 } from "lucide-react";
import type { Journey, UserInfo } from "@/lib/types";
import { flagEmoji } from "@/lib/geo/countries";
import { computeStats, formatKm, journeyStartDate } from "@/lib/stats";
import { formatDate } from "@/lib/engine/timeline";
import { StaticMap } from "./StaticMap";
import { MODE_ICON } from "./modeIcons";
import { PhotoViewer, journeyPhotos } from "./PhotoViewer";

export function displayName(user: UserInfo | null | undefined) {
  if (!user || user.isGuest) return "Guest traveler";
  return user.name || user.email?.split("@")[0] || "Traveler";
}

export function Avatar({ user, size = 40 }: { user: UserInfo | null | undefined; size?: number }) {
  const name = displayName(user);
  const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <span className="grid shrink-0 place-items-center rounded-full bg-brand font-semibold text-white ring-2 ring-white" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden>
      {initials || "W"}
    </span>
  );
}

function routeLine(j: Journey) {
  const first = j.stops[0]?.place.name, last = j.stops[j.stops.length - 1]?.place.name;
  if (!first) return "No destinations yet";
  return first && last && first !== last ? `${first} → ${last}` : first;
}

function mainMode(j: Journey) {
  return computeStats([j]).favoriteMode ?? "plane";
}

function ActionsMenu({ onDuplicate, onDelete }: { onDuplicate?: () => void; onDelete?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!onDuplicate && !onDelete) return null;
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} onBlur={() => setTimeout(() => setOpen(false), 150)} className="rounded p-1 text-ink/60 hover:bg-ink/[0.05] hover:text-ink" aria-label="Journey actions">
        <ChevronDown className="size-5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-20 mt-1 w-40 overflow-hidden rounded-md border border-line bg-white py-1 text-sm shadow-lg">
          {onDuplicate && <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onDuplicate(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-ink/[0.04]"><Copy className="size-3.5" /> Duplicate</button>}
          {onDelete && <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); onDelete(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-600 hover:bg-red-50"><Trash2 className="size-3.5" /> Delete</button>}
        </div>
      )}
    </div>
  );
}

function StatRow({ items }: { items: [string, string | number][] }) {
  return (
    <div className="flex">
      {items.map(([label, value], i) => (
        <div key={label} className={`min-w-0 pr-5 ${i ? "border-l border-line pl-5" : ""}`}>
          <div className="text-[13px] text-muted">{label}</div>
          <div className="mt-0.5 text-2xl font-light tabular-nums text-ink">{value}</div>
        </div>
      ))}
    </div>
  );
}

/** A journey shown as an activity in the dashboard feed. */
export function JourneyFeedItem({ journey, user, onDuplicate, onDelete }: { journey: Journey; user: UserInfo | null; onDuplicate?: () => void; onDelete?: () => void }) {
  const stats = useMemo(() => computeStats([journey]), [journey]);
  const ModeIcon = MODE_ICON[mainMode(journey)];
  const hasDates = journey.stops.some((s) => s.arrival);
  const date = hasDates ? formatDate(journeyStartDate(journey)) : String(journey.year);
  const photos = useMemo(() => journeyPhotos(journey), [journey]);
  const [view, setView] = useState<number | null>(null);
  return (
    <article className="card">
      <div className="flex gap-4 px-5 pt-5">
        <div className="flex w-10 flex-col items-center gap-4">
          <Avatar user={user} />
          <ModeIcon className="size-6 text-ink" strokeWidth={1.6} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-semibold">{displayName(user)}</div>
              <div className="truncate text-xs text-muted">{date} · {routeLine(journey)}{journey.isPublic && " · Public"}</div>
            </div>
            <ActionsMenu onDuplicate={onDuplicate} onDelete={onDelete} />
          </div>
          <Link href={`/journeys/${journey.id}`} className="mt-3 block text-2xl font-semibold tracking-tight hover:text-brand">{journey.title}</Link>
          <div className="mt-3">
            <StatRow items={[["Distance", formatKm(stats.distanceKm)], ["Countries", stats.countries], ["Cities", stats.cities], ...(stats.travelDays ? [["Days", stats.travelDays] as [string, number]] : [])]} />
          </div>
        </div>
      </div>
      <div className={`mx-5 mt-5 grid gap-0.5 overflow-hidden rounded-sm ${photos.length ? "grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}`}>
        <Link href={`/journeys/${journey.id}`} className="group relative block">
          <StaticMap journey={journey} className="h-full w-full" />
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded bg-white px-2.5 py-1.5 text-xs font-semibold shadow transition group-hover:text-brand">
            <Play className="size-3.5" fill="currentColor" /> Open in studio
          </span>
        </Link>
        {photos.length > 0 && (
          <div className={`grid gap-0.5 ${photos.length > 1 ? "grid-rows-2" : ""}`}>
            {photos.slice(0, 2).map((p, i) => (
              <button key={p.url} onClick={() => setView(i)} className="relative min-h-0 overflow-hidden bg-ink/[0.05]" aria-label={`View photos from ${journey.title}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition hover:scale-[1.03]" />
                {i === 1 && photos.length > 2 && <span className="absolute inset-0 grid place-items-center bg-black/45 text-lg font-semibold text-white">+{photos.length - 2}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <PhotoViewer photos={photos} index={view} onClose={() => setView(null)} />
      <div className="flex items-center justify-between px-5 py-3">
        <div className="flex gap-1 text-base">{[...new Set(journey.stops.map((s) => s.place.countryCode).filter(Boolean))].slice(0, 8).map((c) => <span key={c} title={c}>{flagEmoji(c!)}</span>)}</div>
        <div className="flex gap-2">
          <Link href={`/journeys/${journey.id}`} className="grid size-9 place-items-center rounded border border-line text-ink/70 hover:text-ink" aria-label="Edit journey"><Pencil className="size-4" /></Link>
          {journey.isPublic && journey.shareId && <Link href={`/share/${journey.shareId}`} className="grid size-9 place-items-center rounded border border-line text-ink/70 hover:text-ink" aria-label="Open public page"><Globe className="size-4" /></Link>}
        </div>
      </div>
    </article>
  );
}

/** A compact journey card for grids. */
export function JourneyCard({ journey, onDuplicate, onDelete }: { journey: Journey; onDuplicate?: () => void; onDelete?: () => void; index?: number }) {
  const stats = useMemo(() => computeStats([journey]), [journey]);
  const photoCount = journey.stops.reduce((n, s) => n + s.photos.length, 0);
  const ModeIcon = MODE_ICON[mainMode(journey)];
  return (
    <article className="card flex flex-col overflow-hidden transition hover:shadow-md">
      <Link href={`/journeys/${journey.id}`} className="relative block">
        <StaticMap journey={journey} className="w-full" />
        {photoCount > 0 && <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded bg-white/95 px-1.5 py-0.5 text-[11px] font-semibold shadow-sm"><Camera className="size-3" /> {photoCount}</span>}
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <Link href={`/journeys/${journey.id}`} className="block truncate text-lg font-semibold tracking-tight hover:text-brand">{journey.title}</Link>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
              <ModeIcon className="size-3.5 shrink-0" /> {routeLine(journey)}
            </p>
          </div>
          <ActionsMenu onDuplicate={onDuplicate} onDelete={onDelete} />
        </div>
        <div className="mt-4 grid grid-cols-3 border-t border-line pt-3 text-xs text-muted">
          <span><b className="block text-base font-semibold text-ink">{journey.stops.length}</b>stops</span>
          <span><b className="block text-base font-semibold text-ink">{stats.countries}</b>countries</span>
          <span><b className="block text-base font-semibold text-ink">{formatKm(stats.distanceKm)}</b>distance</span>
        </div>
      </div>
    </article>
  );
}

export function StatTile({ label, value, sub, accent }: { label: string; value: string | number; sub?: string; accent?: boolean }) {
  return (
    <div className="card p-4">
      <div className="text-[13px] text-muted">{label}</div>
      <div className={`mt-1 text-3xl font-light tabular-nums ${accent ? "text-brand" : "text-ink"}`}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</div>
      {sub && <div className="mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

