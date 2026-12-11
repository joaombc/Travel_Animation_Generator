"use client";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import type { Journey } from "@/lib/types";
import { flagEmoji } from "@/lib/geo/countries";

export interface ViewerPhoto {
  url: string;
  caption: string;
}

/** Every photo of a journey, in itinerary order, captioned with its destination. */
export function journeyPhotos(journey: Journey): ViewerPhoto[] {
  return journey.stops.flatMap((s) => s.photos.map((url) => ({ url, caption: `${flagEmoji(s.place.countryCode)} ${s.place.name}${s.place.country ? `, ${s.place.country}` : ""}` })));
}

/** Full-screen photo viewer. Arrow keys move between photos, Escape closes. */
export function PhotoViewer({ photos, index, onClose }: { photos: ViewerPhoto[]; index: number | null; onClose: () => void }) {
  const [i, setI] = useState(index ?? 0);
  useEffect(() => { if (index != null) setI(index); }, [index]);
  const open = index != null && photos.length > 0;
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setI((v) => Math.min(photos.length - 1, v + 1));
      if (e.key === "ArrowLeft") setI((v) => Math.max(0, v - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, photos.length, onClose]);
  if (!open) return null;
  const p = photos[Math.min(i, photos.length - 1)];
  return createPortal(
    <div className="fixed inset-0 z-[100] flex flex-col bg-black/95 text-white" role="dialog" aria-modal aria-label="Photos" onClick={onClose}>
      <div className="flex items-center justify-between p-4 text-sm" onClick={(e) => e.stopPropagation()}>
        <span className="truncate">{p.caption}</span>
        <span className="flex items-center gap-4">
          <span className="tabular-nums text-white/60">{i + 1} / {photos.length}</span>
          <button onClick={onClose} className="rounded-full p-1.5 hover:bg-white/10" aria-label="Close"><X className="size-5" /></button>
        </span>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-14 pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img key={p.url} src={p.url} alt={p.caption} className="max-h-full max-w-full object-contain" onClick={(e) => e.stopPropagation()} />
        {i > 0 && (
          <button onClick={(e) => { e.stopPropagation(); setI(i - 1); }} className="absolute left-3 rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Previous photo"><ChevronLeft className="size-6" /></button>
        )}
        {i < photos.length - 1 && (
          <button onClick={(e) => { e.stopPropagation(); setI(i + 1); }} className="absolute right-3 rounded-full bg-white/10 p-2 hover:bg-white/20" aria-label="Next photo"><ChevronRight className="size-6" /></button>
        )}
      </div>
    </div>,
    document.body,
  );
}
