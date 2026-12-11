"use client";
import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Copy, Globe, Link2, Lock, X } from "lucide-react";
import type { Journey } from "@/lib/types";
import { api } from "@/lib/api";

export function ShareDialog({ open, onClose, journey, onUpdated }: { open: boolean; onClose: () => void; journey: Journey; onUpdated: (j: Journey) => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const url = journey.shareId && typeof window !== "undefined" ? `${window.location.origin}/share/${journey.shareId}` : "";

  const toggle = async (isPublic: boolean) => {
    setBusy(true);
    setError(null);
    try {
      const { journey: j } = await api.shareJourney(journey.id, isPublic);
      onUpdated(j);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update sharing");
    } finally {
      setBusy(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div initial={{ y: 16, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }} onClick={(e) => e.stopPropagation()} className="relative w-full max-w-md rounded-3xl border border-white/10 bg-[#0c0f16] p-6" role="dialog" aria-modal="true" aria-label="Share journey">
            <button className="absolute right-4 top-4 rounded-full p-1.5 text-white/50 hover:bg-white/10" onClick={onClose} aria-label="Close"><X className="size-4" /></button>
            <h2 className="font-display text-xl">Share “{journey.title}”</h2>
            <p className="mt-1 text-sm text-white/50">Anyone with the link can watch the animation and explore the map. They can’t edit it.</p>
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button disabled={busy} onClick={() => toggle(false)} className={`flex items-center gap-2 rounded-xl border p-3 text-left text-sm ${!journey.isPublic ? "border-gold/60 bg-gold/10" : "border-white/10"}`}>
                <Lock className="size-4" /> Private
              </button>
              <button disabled={busy} onClick={() => toggle(true)} className={`flex items-center gap-2 rounded-xl border p-3 text-left text-sm ${journey.isPublic ? "border-gold/60 bg-gold/10" : "border-white/10"}`}>
                <Globe className="size-4" /> Public link
              </button>
            </div>
            {journey.isPublic && url && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-white/[0.04] p-2 pl-3">
                <Link2 className="size-4 shrink-0 text-white/40" />
                <input readOnly value={url} className="min-w-0 flex-1 bg-transparent text-sm text-white/80 outline-none" onFocus={(e) => e.currentTarget.select()} />
                <button
                  className="btn-primary h-8 px-3 text-xs"
                  onClick={async () => {
                    await navigator.clipboard.writeText(url);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  }}
                >
                  {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} {copied ? "Copied" : "Copy"}
                </button>
              </div>
            )}
            {error && <p className="mt-3 text-sm text-red-300">{error}</p>}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
