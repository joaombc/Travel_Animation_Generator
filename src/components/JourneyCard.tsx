"use client";
import Link from "next/link";
import { useId, useMemo } from "react";
import { motion } from "framer-motion";
import { Copy, Globe, MoreHorizontal, Trash2 } from "lucide-react";
import { useState } from "react";
import type { Journey, LngLat } from "@/lib/types";
import { localRoute } from "@/lib/transport";
import { unwrapLngs } from "@/lib/geo/sphere";
import { flagEmoji } from "@/lib/geo/countries";
import { computeStats, formatKm, journeyStartDate } from "@/lib/stats";
import { formatDate } from "@/lib/engine/timeline";

/** Equirectangular thumbnail of a journey's routes, unwrapped so date-line crossings stay continuous. */
export function MiniRoute({ journey, color = "#f5c46b", className = "" }: { journey: Journey; color?: string; className?: string }) {
  const { paths, dots, box } = useMemo(() => {
    const lines: LngLat[][] = journey.legs.map((leg, i) => {
      if (leg.route?.coords?.length) return leg.route.coords;
      const a = journey.stops[i]?.place, b = journey.stops[i + 1]?.place;
      return a && b ? localRoute(leg.mode, [a.lng, a.lat], [b.lng, b.lat]).coords : [];
    });
    // Unwrap all legs into one continuous longitude frame.
    const flat = unwrapLngs(lines.flat());
    let k = 0;
    const un = lines.map((l) => l.map(() => flat[k++]));
    const all = flat.length ? flat : journey.stops.map((s) => [s.place.lng, s.place.lat] as LngLat);
    if (!all.length) return { paths: [], dots: [], box: [0, 0, 1, 1] };
    const xs = all.map((p) => p[0]), ys = all.map((p) => -p[1]);
    let [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const pad = Math.max(2, (x1 - x0) * 0.12, (y1 - y0) * 0.12);
    x0 -= pad; x1 += pad; y0 -= pad; y1 += pad;
    // Keep a 16:9 aspect.
    const w = x1 - x0, h = y1 - y0;
    if (w / h < 16 / 9) { const nw = (h * 16) / 9; x0 -= (nw - w) / 2; x1 = x0 + nw; } else { const nh = (w * 9) / 16; y0 -= (nh - h) / 2; y1 = y0 + nh; }
    const d = un.map((l) => l.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(2)} ${(-p[1]).toFixed(2)}`).join(""));
    const stopPts: LngLat[] = [];
    un.forEach((l, i) => { if (l.length) { if (i === 0) stopPts.push(l[0]); stopPts.push(l[l.length - 1]); } });
    if (!stopPts.length && all[0]) stopPts.push(all[0]);
    return { paths: d, dots: stopPts, box: [x0, y0, x1 - x0, y1 - y0] };
  }, [journey]);
  const sw = box[2] / 220;
  const gid = useId().replace(/:/g, "");
  return (
    <svg viewBox={box.join(" ")} className={className} preserveAspectRatio="xMidYMid slice" aria-hidden>
      <defs>
        <pattern id={gid} width="10" height="10" patternUnits="userSpaceOnUse">
          <path d="M10 0H0V10" fill="none" stroke="white" strokeOpacity="0.05" strokeWidth={sw * 0.6} />
        </pattern>
      </defs>
      <rect x={box[0]} y={box[1]} width={box[2]} height={box[3]} fill={`url(#${gid})`} />
      {paths.map((d, i) => (
        <path key={i} d={d} fill="none" stroke={color} strokeWidth={sw * 2.2} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 ${sw * 3}px ${color})` }} />
      ))}
      {dots.map((p, i) => (
        <circle key={i} cx={p[0]} cy={-p[1]} r={sw * 3.2} fill="#fff" />
      ))}
    </svg>
  );
}

export function JourneyCard({ journey, onDuplicate, onDelete, index = 0 }: { journey: Journey; onDuplicate?: () => void; onDelete?: () => void; index?: number }) {
  const stats = useMemo(() => computeStats([journey]), [journey]);
  const [menu, setMenu] = useState(false);
  const flags = [...new Set(journey.stops.map((s) => s.place.countryCode).filter(Boolean))].slice(0, 6);
  const first = journey.stops[0]?.place.name, last = journey.stops[journey.stops.length - 1]?.place.name;
  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }} className="group relative">
      <Link href={`/journeys/${journey.id}`} className="block overflow-hidden rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.02] transition hover:-translate-y-0.5 hover:border-white/15 hover:shadow-[0_20px_60px_-20px_rgba(245,196,107,0.25)]">
        <div className="relative aspect-[16/9] bg-[radial-gradient(ellipse_at_center,#132036,#070a12)]">
          {journey.stops.length ? <MiniRoute journey={journey} color={journey.settings.routeColor === "#111111" ? "#f5c46b" : journey.settings.routeColor} className="absolute inset-0 h-full w-full" /> : (
            <div className="grid h-full place-items-center text-xs text-white/30">No destinations yet</div>
          )}
          <div className="absolute left-3 top-3 flex gap-1 text-base">{flags.map((c) => <span key={c}>{flagEmoji(c)}</span>)}</div>
          {journey.isPublic && <span className="chip absolute right-3 top-3 bg-black/40"><Globe className="size-3" /> Public</span>}
        </div>
        <div className="p-4">
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="truncate font-display text-lg text-white">{journey.title}</h3>
            <span className="shrink-0 text-xs text-white/40">{journey.year}</span>
          </div>
          <p className="mt-0.5 truncate text-xs text-white/50">
            {first && last && first !== last ? `${first} → ${last}` : first ?? "Empty journey"}
            {journey.stops.some((s) => s.arrival) && ` · ${formatDate(journeyStartDate(journey))}`}
          </p>
          <div className="mt-3 flex gap-4 text-[11px] text-white/55">
            <span><b className="font-semibold text-white">{journey.stops.length}</b> stops</span>
            <span><b className="font-semibold text-white">{stats.countries}</b> countries</span>
            <span><b className="font-semibold text-white">{formatKm(stats.distanceKm)}</b></span>
          </div>
        </div>
      </Link>
      {(onDuplicate || onDelete) && (
        <div className="absolute bottom-3 right-3">
          <button onClick={() => setMenu(!menu)} onBlur={() => setTimeout(() => setMenu(false), 150)} className="rounded-full p-1.5 text-white/40 opacity-0 transition hover:bg-white/10 hover:text-white group-hover:opacity-100 focus:opacity-100" aria-label="Journey actions">
            <MoreHorizontal className="size-4" />
          </button>
          {menu && (
            <div className="absolute bottom-full right-0 z-10 mb-1 w-40 overflow-hidden rounded-xl border border-white/10 bg-[#141823] py-1 text-sm shadow-xl">
              {onDuplicate && <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setMenu(false); onDuplicate(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-white/80 hover:bg-white/5"><Copy className="size-3.5" /> Duplicate</button>}
              {onDelete && <button onMouseDown={(e) => e.preventDefault()} onClick={() => { setMenu(false); onDelete(); }} className="flex w-full items-center gap-2 px-3 py-2 text-left text-red-300 hover:bg-red-500/10"><Trash2 className="size-3.5" /> Delete</button>}
            </div>
          )}
        </div>
      )}
    </motion.div>
  );
}

export function StatTile({ label, value, sub, accent }: { label: string; value: string | number; sub?: string; accent?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${accent ? "border-gold/25 bg-gold/[0.06]" : "border-white/[0.07] bg-white/[0.03]"}`}>
      <div className="text-[11px] uppercase tracking-[0.14em] text-white/45">{label}</div>
      <div className={`mt-1.5 font-display text-3xl tabular-nums ${accent ? "text-gold" : "text-white"}`}>{typeof value === "number" ? value.toLocaleString("en-US") : value}</div>
      {sub && <div className="mt-0.5 text-xs text-white/45">{sub}</div>}
    </div>
  );
}
