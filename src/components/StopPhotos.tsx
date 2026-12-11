"use client";
import { useRef, useState } from "react";
import { create } from "zustand";
import { ImagePlus, Loader2, Star, X } from "lucide-react";
import { api } from "@/lib/api";
import { useEditor } from "@/store/editor";
import { MAX_STOP_PHOTOS, type Stop } from "@/lib/types";
import { PHOTO_ACCEPT, PhotoError, imageFiles, preparePhoto } from "@/lib/photos";
import { PhotoViewer } from "./PhotoViewer";
import { flagEmoji } from "@/lib/geo/countries";

interface UploadState {
  done: number;
  total: number;
  errors: string[];
}

/** Upload progress per stop, kept outside the component so it survives collapsing the stop. */
export const useUploads = create<{ byStop: Record<string, UploadState | undefined> }>(() => ({ byStop: {} }));

function setUpload(stopId: string, next: UploadState | undefined) {
  useUploads.setState((s) => ({ byStop: { ...s.byStop, [stopId]: next } }));
}

function currentPhotos(stopId: string) {
  return useEditor.getState().journey?.stops.find((s) => s.id === stopId)?.photos ?? [];
}

/** Prepares and uploads photos for one stop, three at a time, appending each as it finishes. */
export async function uploadStopPhotos(stopId: string, input: FileList | File[] | null) {
  const files = imageFiles(input);
  const running = useUploads.getState().byStop[stopId];
  if (!files.length || (running && running.done < running.total)) return;
  const room = MAX_STOP_PHOTOS - currentPhotos(stopId).length;
  const queue = files.slice(0, Math.max(0, room));
  const errors: string[] = files.length > queue.length ? [`This destination holds up to ${MAX_STOP_PHOTOS} photos, so ${files.length - queue.length} weren’t added.`] : [];
  if (!queue.length) {
    setUpload(stopId, { done: 0, total: 0, errors });
    setTimeout(() => setUpload(stopId, undefined), 6000);
    return;
  }
  const state: UploadState = { done: 0, total: queue.length, errors };
  setUpload(stopId, { ...state });
  // Keep the chosen order even though uploads finish out of order.
  const results: (string | null)[] = new Array(queue.length).fill(null);
  let flushed = 0;
  const flush = () => {
    while (flushed < results.length && results[flushed] !== null) {
      const url = results[flushed++];
      if (url) useEditor.getState().updateStop(stopId, { photos: [...currentPhotos(stopId), url].slice(0, MAX_STOP_PHOTOS) });
    }
  };
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const k = next++;
      try {
        const ready = await preparePhoto(queue[k]);
        results[k] = (await api.upload(ready)).url;
      } catch (e) {
        results[k] = "";
        state.errors.push(e instanceof PhotoError ? e.message : `${queue[k].name}: ${e instanceof Error ? e.message : "upload failed"}`);
      }
      state.done++;
      flush();
      setUpload(stopId, { ...state, errors: [...state.errors] });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  setUpload(stopId, state.errors.length ? { ...state } : undefined);
  if (state.errors.length) setTimeout(() => setUpload(stopId, undefined), 12000);
}

/** Drag-and-drop handlers that upload dropped images to a stop. */
export function useDropPhotos(stopId: string) {
  const [over, setOver] = useState(false);
  const hasFiles = (e: React.DragEvent) => e.dataTransfer.types.includes("Files");
  return {
    over,
    handlers: {
      onDragOver: (e: React.DragEvent) => { if (hasFiles(e)) { e.preventDefault(); setOver(true); } },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setOver(false);
        void uploadStopPhotos(stopId, e.dataTransfer.files);
      },
    },
  };
}

export function UploadStatus({ stopId }: { stopId: string }) {
  const up = useUploads((s) => s.byStop[stopId]);
  if (!up) return null;
  return (
    <div className="space-y-1 text-[11px]">
      {up.done < up.total && (
        <div className="flex items-center gap-2 text-muted">
          <Loader2 className="size-3 animate-spin" /> Uploading {up.done + 1} of {up.total}…
          <span className="h-1 flex-1 overflow-hidden rounded-full bg-ink/[0.07]"><span className="block h-full bg-brand transition-all" style={{ width: `${(up.done / up.total) * 100}%` }} /></span>
        </div>
      )}
      {up.errors.map((e, i) => <p key={i} className="text-red-600">{e}</p>)}
    </div>
  );
}

/** The photo grid inside a stop's details: add, reorder to cover, remove and view. */
export function StopPhotos({ stop }: { stop: Stop }) {
  const update = useEditor((s) => s.updateStop);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useUploads((s) => { const u = s.byStop[stop.id]; return !!u && u.done < u.total; });
  const [view, setView] = useState<number | null>(null);
  const { over, handlers } = useDropPhotos(stop.id);
  const full = stop.photos.length >= MAX_STOP_PHOTOS;
  const caption = `${flagEmoji(stop.place.countryCode)} ${stop.place.name}`;

  return (
    <div {...handlers} onPaste={(e) => { const f = imageFiles(e.clipboardData.files); if (f.length) { e.preventDefault(); void uploadStopPhotos(stop.id, f); } }}
      className={`rounded-lg border border-dashed p-2 transition ${over ? "border-brand bg-brand-soft" : "border-transparent"}`}>
      <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted">
        <span>Photos</span>
        <span className="tabular-nums">{stop.photos.length} / {MAX_STOP_PHOTOS}</span>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {stop.photos.map((url, i) => (
          <div key={url} className="group relative aspect-square overflow-hidden rounded-md border border-line bg-ink/[0.04]">
            <button className="size-full" onClick={() => setView(i)} aria-label={`View photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" loading="lazy" className="size-full object-cover" />
            </button>
            {i === 0 && <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-black/65 px-1 text-[9px] font-semibold uppercase text-white">Cover</span>}
            <div className="absolute right-0.5 top-0.5 flex gap-0.5 opacity-0 transition group-hover:opacity-100 focus-within:opacity-100">
              {i > 0 && (
                <button onClick={() => update(stop.id, { photos: [url, ...stop.photos.filter((p) => p !== url)] })} className="grid size-5 place-items-center rounded-full bg-black/70 text-white" aria-label="Make cover photo" title="Make cover photo">
                  <Star className="size-3" />
                </button>
              )}
              <button onClick={() => update(stop.id, { photos: stop.photos.filter((p) => p !== url) })} className="grid size-5 place-items-center rounded-full bg-black/70 text-white" aria-label="Remove photo" title="Remove photo">
                <X className="size-3" />
              </button>
            </div>
          </div>
        ))}
        {!full && (
          <button onClick={() => fileRef.current?.click()} disabled={busy}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border border-dashed border-ink/20 text-[10px] text-muted transition hover:border-brand hover:text-brand disabled:opacity-60" aria-label="Add photos">
            {busy ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
            {stop.photos.length ? "Add" : "Add photos"}
          </button>
        )}
      </div>
      <input ref={fileRef} type="file" accept={PHOTO_ACCEPT} multiple hidden onChange={(e) => { void uploadStopPhotos(stop.id, e.target.files); e.target.value = ""; }} />
      {!stop.photos.length && <p className="mt-1.5 text-[11px] text-ink/40">Drop photos here or paste them. The first one is the cover.</p>}
      <div className="mt-1.5"><UploadStatus stopId={stop.id} /></div>
      <PhotoViewer photos={stop.photos.map((url) => ({ url, caption }))} index={view} onClose={() => setView(null)} />
    </div>
  );
}
