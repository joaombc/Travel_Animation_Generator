"use client";
import { useEffect, useRef, useState } from "react";
import { Building2, Loader2, MapPin, Plane, Search, Flag, WifiOff } from "lucide-react";
import type { Place } from "@/lib/types";
import { api } from "@/lib/api";
import { flagEmoji } from "@/lib/geo/countries";
import { searchBuiltin } from "@/lib/geo/places";

const KIND_ICON = { airport: Plane, city: Building2, country: Flag, place: MapPin } as const;

export function PlaceSearch({ onPick, placeholder = "Add a city, airport or place…", autoFocus }: { onPick: (p: Place) => void; placeholder?: string; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Place[]>([]);
  const [loading, setLoading] = useState(false);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    // Instant local suggestions while the geocoder is queried (debounced).
    setResults(searchBuiltin(term, 5));
    setHi(0);
    const ctl = new AbortController();
    setLoading(true);
    const id = setTimeout(() => {
      api
        .geocode(term, ctl.signal)
        .then((r) => {
          setResults(r.results);
          setOffline(r.source === "offline");
          setError(null);
        })
        .catch((e) => {
          if (ctl.signal.aborted) return;
          setError(e.message);
          setOffline(true);
        })
        .finally(() => !ctl.signal.aborted && setLoading(false));
    }, 280);
    return () => {
      clearTimeout(id);
      ctl.abort();
    };
  }, [q]);

  const pick = (p: Place) => {
    onPick(p);
    setQ("");
    setResults([]);
    inputRef.current?.focus();
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-white/40" />
        <input
          ref={inputRef}
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(results.length - 1, h + 1)); }
            if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); }
            if (e.key === "Enter" && results[hi]) { e.preventDefault(); pick(results[hi]); }
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          className="field h-11 rounded-xl pl-9 pr-9"
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls="place-results"
          aria-autocomplete="list"
        />
        {loading && <Loader2 className="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-white/40" />}
      </div>
      {open && q.trim().length >= 2 && (
        <div id="place-results" role="listbox" className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-white/10 bg-[#11141c]/98 shadow-2xl backdrop-blur">
          {results.length === 0 && !loading && <div className="px-4 py-3 text-sm text-white/50">{error ?? "No places found."}</div>}
          {results.map((p, i) => {
            const Icon = KIND_ICON[p.kind ?? "place"] ?? MapPin;
            return (
              <button
                key={`${p.name}-${p.lat}-${p.lng}`}
                role="option"
                aria-selected={i === hi}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setHi(i)}
                onClick={() => pick(p)}
                className={`flex w-full items-center gap-3 px-3 py-2.5 text-left text-sm transition ${i === hi ? "bg-white/[0.07]" : ""}`}
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-white/[0.06] text-white/70"><Icon className="size-4" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-white">{p.name}</span>
                  <span className="block truncate text-xs text-white/50">{[p.region, p.country].filter(Boolean).join(", ")}</span>
                </span>
                <span className="text-lg leading-none">{flagEmoji(p.countryCode)}</span>
              </button>
            );
          })}
          {offline && (
            <div className="flex items-center gap-2 border-t border-white/5 px-3 py-2 text-[11px] text-white/45">
              <WifiOff className="size-3" /> Search is down. Showing places from the built-in list.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
