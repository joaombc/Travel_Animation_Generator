"use client";
import { useRef, useState } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AnimatePresence, motion } from "framer-motion";
import {
  Camera, ChevronDown, GripVertical, Loader2, Timer, Trash2,
} from "lucide-react";
import type { Leg, Stop, TransportMode } from "@/lib/types";
import { TRANSPORT_MODES } from "@/lib/types";
import { TRANSPORT, ROUTE_SOURCE_LABEL } from "@/lib/transport";
import { flagEmoji } from "@/lib/geo/countries";
import { StopPhotos, UploadStatus, uploadStopPhotos, useDropPhotos } from "./StopPhotos";
import { PHOTO_ACCEPT } from "@/lib/photos";
import { DurationSlider, formatSeconds } from "./StylePanel";
import { TRAVEL_SECONDS } from "@/lib/engine/presets";
import { autoTravelMs } from "@/lib/engine/timeline";
import { formatKm, legDistanceKm } from "@/lib/stats";
import { formatDate } from "@/lib/engine/timeline";
import { useEditor } from "@/store/editor";
import { PlaceSearch } from "./PlaceSearch";

export { MODE_ICON } from "./modeIcons";
import { MODE_ICON } from "./modeIcons";

function LegRow({ leg, index }: { leg: Leg; index: number }) {
  const journey = useEditor((s) => s.journey)!;
  const routing = useEditor((s) => s.routing[leg.id]);
  const setLegMode = useEditor((s) => s.setLegMode);
  const setLegDuration = useEditor((s) => s.setLegDuration);
  const modeSec = journey.settings.travelTime[leg.mode];
  const [open, setOpen] = useState(false);
  const Icon = MODE_ICON[leg.mode];
  const km = legDistanceKm(journey, index);
  const autoSec = Math.round(autoTravelMs(km, leg.mode) / 100) / 10;
  const source = leg.route?.source;
  return (
    <div className="relative pl-[27px]">
      <div className="absolute bottom-0 left-[27px] top-0 w-px bg-gradient-to-b from-ink/15 via-white/10 to-ink/15" />
      <div className="relative flex items-center gap-2 py-1.5 pl-5">
        <button
          onClick={() => setOpen(!open)}
          className="group flex items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-xs text-ink/80 transition hover:border-brand/40"
          aria-expanded={open}
        >
          <span className="grid size-6 place-items-center rounded-full bg-brand/15 text-brand"><Icon className="size-3.5" /></span>
          {leg.mode === "custom" && leg.customLabel ? leg.customLabel : TRANSPORT[leg.mode].label}
          <ChevronDown className={`size-3 text-ink/40 transition ${open ? "rotate-180" : ""}`} />
        </button>
        <span className="text-[11px] tabular-nums text-ink/40">{formatKm(km)}</span>
        {leg.durationSec != null && (
          <button onClick={() => setOpen(true)} className="flex items-center gap-0.5 rounded-full bg-brand-soft px-1.5 py-0.5 text-[10px] font-semibold text-brand" title="This leg has its own travel time">
            <Timer className="size-3" /> {formatSeconds(leg.durationSec)}
          </button>
        )}
        {routing === "loading" ? (
          <span className="flex items-center gap-1 text-[10px] text-ink/40"><Loader2 className="size-3 animate-spin" /> routing</span>
        ) : source ? (
          <span
            title={leg.route?.provider ? `${ROUTE_SOURCE_LABEL[source]} · ${leg.route.provider}` : ROUTE_SOURCE_LABEL[source]}
            className={`rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider ${
              source === "road" ? "bg-emerald-50 text-emerald-700" : source === "great-circle" ? "bg-sky-50 text-sky-700" : "bg-ink/[0.035] text-ink/50"
            }`}
          >
            {source === "road" ? "real route" : source === "great-circle" ? "great circle" : routing === "failed" ? "approx · no route" : "approx"}
          </span>
        ) : null}
      </div>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden pl-5">
            <div className="mb-2 grid grid-cols-4 gap-1.5 rounded-xl border border-line bg-white p-2">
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
                    }}
                    className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] transition ${on ? "bg-brand/15 text-brand" : "text-muted hover:bg-ink/[0.035] hover:text-ink"}`}
                  >
                    <I className="size-4" />
                    {TRANSPORT[m].label.split(" ")[0]}
                  </button>
                );
              })}
            </div>
            <div className="mb-2 rounded-xl border border-line bg-white p-3">
              <DurationSlider label="Travel time for this leg" value={leg.durationSec} range={TRAVEL_SECONDS}
                autoLabel={modeSec != null ? `Same as all ${TRANSPORT[leg.mode].label.toLowerCase()} trips · ${formatSeconds(modeSec)}` : `Auto · ${formatSeconds(autoSec)}`}
                onChange={(sec) => setLegDuration(leg.id, sec)} />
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
  return (
    <div className="space-y-3 px-3 pb-3 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] text-muted">
          Arrival
          <input type="date" className="field mt-1" value={stop.arrival ?? ""} onChange={(e) => update(stop.id, { arrival: e.target.value || undefined })} />
        </label>
        <label className="text-[11px] text-muted">
          Departure
          <input type="date" className="field mt-1" value={stop.departure ?? ""} min={stop.arrival} onChange={(e) => update(stop.id, { departure: e.target.value || undefined })} />
        </label>
      </div>
      <div className="flex items-center gap-1 rounded-lg bg-ink/[0.035] p-1 text-xs">
        {(["stay", "layover"] as const).map((k) => (
          <button key={k} onClick={() => update(stop.id, { kind: k })} className={`flex-1 rounded-md py-1.5 capitalize transition ${stop.kind === k ? "bg-ink/[0.07] text-ink" : "text-muted hover:text-ink"}`}>
            {k === "stay" ? "Stayed here" : "Layover only"}
          </button>
        ))}
      </div>
      {stop.kind === "layover" && (
        <label className="flex items-center gap-2 text-xs text-ink/80">
          <input type="checkbox" checked={!!stop.countAsVisited} onChange={(e) => update(stop.id, { countAsVisited: e.target.checked })} className="accent-brand" />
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
      <StopPhotos stop={stop} />
      <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-xs text-ink/80">
          <input type="checkbox" checked={stop.showMemory !== false} onChange={(e) => update(stop.id, { showMemory: e.target.checked })} className="accent-brand" />
          Show photos & note in the video
        </label>
        <button onClick={() => remove(stop.id)} className="flex items-center gap-1 rounded-md px-2 py-1 text-xs text-red-600/80 hover:bg-red-50 hover:text-red-600">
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
  const rowFile = useRef<HTMLInputElement>(null);
  const { over, handlers } = useDropPhotos(stop.id);
  const dates = [formatDate(stop.arrival), stop.departure && stop.departure !== stop.arrival ? formatDate(stop.departure) : null].filter(Boolean).join(" → ");
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`relative ${isDragging ? "z-20" : ""}`} {...handlers}>
      <div className={`overflow-hidden rounded-lg border transition ${over ? "border-brand ring-2 ring-brand/25" : ""} ${selected ? "border-brand/40 bg-ink/[0.06]" : "border-line bg-white hover:bg-ink/[0.035]"} ${isDragging ? "shadow-2xl ring-1 ring-brand/40" : ""}`}>
        <div className="flex items-center gap-2 p-2.5">
          <button {...attributes} {...listeners} className="cursor-grab touch-none rounded p-1 text-ink/40 hover:text-muted active:cursor-grabbing" aria-label={`Reorder ${stop.place.name}`}>
            <GripVertical className="size-4" />
          </button>
          <span className={`grid size-7 shrink-0 place-items-center rounded-full text-[11px] font-semibold ${index === 0 ? "bg-brand text-white" : index === total - 1 ? "bg-ink text-white" : stop.kind === "layover" ? "border border-ink/20 text-muted" : "bg-ink/[0.07] text-ink"}`}>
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
              <span className="truncate text-sm font-medium text-ink">{stop.place.name}</span>
              {stop.kind === "layover" && <span className="rounded bg-ink/[0.07] px-1 text-[9px] uppercase tracking-wider text-muted">layover</span>}
            </div>
            <div className="truncate text-[11px] text-ink/40">
              {flagEmoji(stop.place.countryCode)} {stop.place.country}
              {dates && <span className="ml-1.5 text-ink/40">· {dates}</span>}
            </div>
          </button>
          {stop.photos[0] ? (
            <span className="relative shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={stop.photos[0]} alt="" className="size-9 rounded-md object-cover" />
              {stop.photos.length > 1 && <span className="absolute -bottom-1 -right-1 rounded-full bg-ink px-1 text-[9px] font-semibold text-white ring-2 ring-white">{stop.photos.length}</span>}
            </span>
          ) : (
            <button onClick={() => { select(stop.id); rowFile.current?.click(); }} className="grid size-9 shrink-0 place-items-center rounded-md text-ink/35 hover:bg-ink/[0.05] hover:text-brand" aria-label={`Add photos to ${stop.place.name}`} title="Add photos">
              <Camera className="size-4" />
            </button>
          )}
          <input ref={rowFile} type="file" accept={PHOTO_ACCEPT} multiple hidden onChange={(e) => { void uploadStopPhotos(stop.id, e.target.files); e.target.value = ""; }} />
        </div>
        {!selected && <div className="px-3 empty:hidden [&:has(*)]:pb-2"><UploadStatus stopId={stop.id} /></div>}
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
        <div className="rounded-lg border border-dashed border-line p-6 text-center text-sm text-ink/40">
          Search for the first place of your journey.
          <br />
          Wayline links each new stop to the one before it.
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
