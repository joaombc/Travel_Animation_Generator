"use client";
import { useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "framer-motion";
import {
  Bike, Bus, Car, ChevronDown, Footprints, GripVertical, ImagePlus, Loader2, Plane, Ship, Sparkles, TrainFront, Trash2, X,
} from "lucide-react";
import type { Leg, Stop, TransportMode } from "@/lib/types";
import { TRANSPORT_MODES } from "@/lib/types";
import { TRANSPORT, ROUTE_SOURCE_LABEL } from "@/lib/transport";
import { flagEmoji } from "@/lib/geo/countries";
import { formatKm, legDistanceKm } from "@/lib/stats";
import { formatDate } from "@/lib/engine/timeline";
import { useEditor } from "@/store/editor";
import { api } from "@/lib/api";
import { PlaceSearch } from "./PlaceSearch";

export const MODE_ICON: Record<TransportMode, typeof Plane> = {
  plane: Plane, ship: Ship, car: Car, bus: Bus, train: TrainFront, bike: Bike, walk: Footprints, custom: Sparkles,
};

function LegRow({ leg, index }: { leg: Leg; index: number }) {
  const journey = useEditor((s) => s.journey)!;
  const routing = useEditor((s) => s.routing[leg.id]);
  const setLegMode = useEditor((s) => s.setLegMode);
  const [open, setOpen] = useState(false);
  const Icon = MODE_ICON[leg.mode];
  const km = legDistanceKm(journey, index);
  const source = leg.route?.source;
  return (
    <div className="relative pl-[27px]">
      <div className="absolute bottom-0 left-[27px] top-0 w-px bg-gradient-to-b from-white/15 via-white/10 to-white/15" />
      <div className="relative flex items-center gap-2 py-1.5 pl-5">
        <button
          onClick={() => setOpen(!open)}
          className="group flex items-center gap-2 rounded-full border border-white/10 bg-[#11151e] py-1 pl-1 pr-3 text-xs text-white/80 transition hover:border-gold/40"
          aria-expanded={open}
        >
          <span className="grid size-6 place-items-center rounded-full bg-gold/15 text-gold"><Icon className="size-3.5" /></span>
          {leg.mode === "custom" && leg.customLabel ? leg.customLabel : TRANSPORT[leg.mode].label}
          <ChevronDown className={`size-3 text-white/40 transition ${open ? "rotate-180" : ""}`} />
        </button>
        <span className="text-[11px] tabular-nums text-white/45">{formatKm(km)}</span>
        {routing === "loading" ? (
          <span className="flex items-center gap-1 text-[10px] text-white/40"><Loader2 className="size-3 animate-spin" /> routing</span>
        ) : source ? (
          <span
            title={leg.route?.provider ? `${ROUTE_SOURCE_LABEL[source]} · ${leg.route.provider}` : ROUTE_SOURCE_LABEL[source]}
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
              source === "road" ? "bg-emerald-400/10 text-emerald-300" : source === "great-circle" ? "bg-sky-400/10 text-sky-300" : "bg-white/5 text-white/45"
            }`}
          >
            {source === "road" ? "real route" : source === "great-circle" ? "great circle" : routing === "failed" ? "approx · no route" : "approx"}
          </span>
        ) : null}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden pl-5">
            <div className="mb-2 grid grid-cols-4 gap-1.5 rounded-xl border border-white/10 bg-[#0f1219] p-2">
              {TRANSPORT_MODES.map((m) => {
                const I = MODE_ICON[m];
                const on = m === leg.mode;
                return (
                  <button
                    key={m}
                    onClick={() => {
                      if (m === "custom") {
                        const label = window.prompt("Name this transport (e.g. Cable car, Helicopter)", leg.customLabel ?? "");
                        if (label === null) return;
                        setLegMode(leg.id, m, label.trim() || undefined);
                      } else setLegMode(leg.id, m);
                      setOpen(false);
                    }}
                    className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] transition ${on ? "bg-gold/15 text-gold" : "text-white/60 hover:bg-white/5 hover:text-white"}`}
                  >
                    <I className="size-4" />
                    {TRANSPORT[m].label.split(" ")[0]}
                  </button>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function StopDetails({ stop }: { stop: Stop }) {
  const update = useEditor((s) => s.updateStop);
  const remove = useEditor((s) => s.removeStop);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const upload = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    setErr(null);
    try {
      const urls: string[] = [];
      for (const f of Array.from(files).slice(0, 6)) urls.push((await api.upload(f)).url);
      update(stop.id, { photos: [...stop.photos, ...urls].slice(0, 12) });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-3 px-3 pb-3 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-white/50">
          Arrival
          <input type="date" className="field mt-1" value={stop.arrival ?? ""} onChange={(e) => update(stop.id, { arrival: e.target.value || undefined })} />
        </label>
        <label className="text-[11px] text-white/50">
          Departure
          <input type="date" className="field mt-1" value={stop.departure ?? ""} min={stop.arrival} onChange={(e) => update(stop.id, { departure: e.target.value || undefined })} />
        </label>
      </div>
      <div className="flex items-center gap-1 rounded-lg bg-white/[0.04] p-1 text-xs">
        {(["stay", "layover"] as const).map((k) => (
          <button key={k} onClick={() => update(stop.id, { kind: k })} className={`flex-1 rounded-md py-1.5 capitalize transition ${stop.kind === k ? "bg-white/10 text-white" : "text-white/50 hover:text-white"}`}>
            {k === "stay" ? "Stayed here" : "Layover only"}
          </button>
        ))}
      </div>
      {stop.kind === "layover" && (
        <label className="flex items-center gap-2 text-xs text-white/70">
          <input type="checkbox" checked={!!stop.countAsVisited} onChange={(e) => update(stop.id, { countAsVisited: e.target.checked })} className="accent-[#f5c46b]" />
          Count as a visited city in statistics
        </label>
      )}
      <textarea
        className="field min-h-[64px] resize-y"
        placeholder="A memory from this place…"
        value={stop.notes ?? ""}
        maxLength={2000}
        onChange={(e) => update(stop.id, { notes: e.target.value || undefined })}
      />
      <div>
        <div className="flex flex-wrap gap-2">
          {stop.photos.map((url) => (
            <div key={url} className="group relative size-16 overflow-hidden rounded-lg border border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="size-full object-cover" />
              <button
                onClick={() => update(stop.id, { photos: stop.photos.filter((p) => p !== url) })}
                className="absolute right-0.5 top-0.5 grid size-5 place-items-center rounded-full bg-black/70 opacity-0 transition group-hover:opacity-100"
                aria-label="Remove photo"
              >
                <X className="size-3" />
              </button>
            </div>
          ))}
          <button onClick={() => fileRef.current?.click()} className="grid size-16 place-items-center rounded-lg border border-dashed border-white/15 text-white/40 transition hover:border-gold/50 hover:text-gold" aria-label="Add photos">
            {uploading ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          </button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden onChange={(e) => upload(e.target.files)} />
        </div>
        {err && <p className="mt-1 text-[11px] text-red-300">{err}</p>}
      </div>
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-xs text-white/70">
          <input type="checkbox" checked={stop.showMemory !== false} onChange={(e) => update(stop.id, { showMemory: e.target.checked })} className="accent-[#f5c46b]" />
          Show photo & note in the video
        </label>
        <button onClick={() => remove(stop.id)} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-300/80 hover:bg-red-500/10 hover:text-red-300">
          <Trash2 className="size-3.5" /> Remove
        </button>
      </div>
    </div>
  );
}

function StopRow({ stop, index, total, onFocus }: { stop: Stop; index: number; total: number; onFocus: (s: Stop) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stop.id });
  const selected = useEditor((s) => s.selectedStop === stop.id);
  const select = useEditor((s) => s.selectStop);
  const dates = [formatDate(stop.arrival), stop.departure && stop.departure !== stop.arrival ? formatDate(stop.departure) : null].filter(Boolean).join(" → ");
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`relative ${isDragging ? "z-20" : ""}`}>
      <div className={`overflow-hidden rounded-2xl border transition ${selected ? "border-gold/40 bg-white/[0.06]" : "border-white/[0.07] bg-white/[0.03] hover:bg-white/[0.05]"} ${isDragging ? "shadow-2xl ring-1 ring-gold/40" : ""}`}>
        <div className="flex items-center gap-2 p-2.5">
          <button {...attributes} {...listeners} className="cursor-grab touch-none rounded p-1 text-white/25 hover:text-white/60 active:cursor-grabbing" aria-label={`Reorder ${stop.place.name}`}>
            <GripVertical className="size-4" />
          </button>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${index === 0 ? "bg-gold text-black" : index === total - 1 ? "bg-white text-black" : stop.kind === "layover" ? "border border-white/25 text-white/60" : "bg-white/10 text-white"}`}>
            {index + 1}
          </span>
          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => {
              select(selected ? null : stop.id);
              onFocus(stop);
            }}
          >
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium text-white">{stop.place.name}</span>
              {stop.kind === "layover" && <span className="rounded bg-white/10 px-1 text-[9px] uppercase tracking-wider text-white/55">layover</span>}
            </div>
            <div className="truncate text-[11px] text-white/45">
              {flagEmoji(stop.place.countryCode)} {stop.place.country}
              {dates && <span className="ml-1.5 text-white/35">· {dates}</span>}
            </div>
          </button>
          {stop.photos[0] && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={stop.photos[0]} alt="" className="size-9 rounded-lg object-cover" />
          )}
        </div>
        <AnimatePresence initial={false}>
          {selected && (
            <motion.div initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden">
              <StopDetails stop={stop} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

export function TimelineEditor({ onFocus }: { onFocus: (s: Stop) => void }) {
  const journey = useEditor((s) => s.journey)!;
  const moveStop = useEditor((s) => s.moveStop);
  const addStop = useEditor((s) => s.addStop);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = journey.stops.findIndex((s) => s.id === e.active.id);
    const to = journey.stops.findIndex((s) => s.id === e.over!.id);
    if (from >= 0 && to >= 0) moveStop(from, to);
  };

  return (
    <div className="space-y-3">
      <PlaceSearch
        autoFocus={journey.stops.length === 0}
        onPick={(p) => {
          addStop(p);
          onFocus({ id: "new", place: p, kind: "stay", photos: [] });
        }}
      />
      {journey.stops.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-sm text-white/45">
          Search for the first place of your journey.
          <br />
          Each new destination connects to the previous one automatically.
        </div>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={journey.stops.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <div>
              {journey.stops.map((s, i) => (
                <div key={s.id}>
                  <StopRow stop={s} index={i} total={journey.stops.length} onFocus={onFocus} />
                  {journey.legs[i] && <LegRow leg={journey.legs[i]} index={i} />}
                </div>
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
