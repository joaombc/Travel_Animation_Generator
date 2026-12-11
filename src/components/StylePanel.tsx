"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Music, Save, Trash2, Upload } from "lucide-react";
import type { AnimationSettings, CameraStyle, FontId, MapStyleId, MarkerStyle, PresetId, SavedPreset, TransportMode } from "@/lib/types";
import { TRANSPORT_MODES } from "@/lib/types";
import { PRESETS, ROUTE_COLORS, STOP_SECONDS, TRAVEL_SECONDS } from "@/lib/engine/presets";
import { TRANSPORT } from "@/lib/transport";
import { MODE_ICON } from "./modeIcons";
import { MAP_STYLES } from "@/lib/render/mapStyles";
import { api } from "@/lib/api";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink/40">{title}</h3>
      {children}
    </section>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-ink/[0.035] p-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} className={`flex-1 rounded-lg px-2 py-1.5 text-xs transition ${value === v ? "bg-ink/[0.07] bg-ink/[0.07] text-ink shadow" : "text-muted hover:text-ink"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-1 text-sm text-ink/80">
      {label}
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition ${checked ? "bg-brand" : "bg-ink/10"}`}
      >
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm text-ink/80">
      <span className="flex justify-between">
        {label} <span className="font-mono text-xs text-muted">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 w-full" />
    </label>
  );
}

export function formatSeconds(sec: number) {
  if (sec < 60) return `${sec % 1 ? sec.toFixed(1) : sec} s`;
  const m = Math.floor(sec / 60), r = Math.round(sec % 60);
  return `${m}:${String(r).padStart(2, "0")}`;
}

/**
 * A slider for a duration whose leftmost position means "Auto".
 * `value` undefined is Auto; `autoLabel` says what Auto means here.
 */
export function DurationSlider({ label, icon, value, range, autoLabel, onChange }: {
  label: React.ReactNode;
  icon?: React.ReactNode;
  value: number | undefined;
  range: { min: number; max: number };
  autoLabel: string;
  onChange: (sec: number | undefined) => void;
}) {
  const step = 0.5;
  const pos = value == null ? range.min - step : value;
  return (
    <label className="block text-sm text-ink/80">
      <span className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5">{icon}{label}</span>
        <span className={`font-mono text-xs ${value == null ? "text-ink/40" : "font-semibold text-brand"}`}>{value == null ? autoLabel : formatSeconds(value)}</span>
      </span>
      <input type="range" min={range.min - step} max={range.max} step={step} value={pos}
        onChange={(e) => { const v = Number(e.target.value); onChange(v < range.min ? undefined : v); }}
        className="mt-1 w-full" aria-valuetext={value == null ? autoLabel : `${value} seconds`} />
    </label>
  );
}

export function StylePanel({ settings, onChange, onPreset, showIntroFields = true, modes, durationMs }: {
  /** Transport modes the animation uses; their timing rows come first. */
  modes?: TransportMode[];
  /** Length of the animation with these settings, shown under the timing controls. */
  durationMs?: number;
  settings: AnimationSettings;
  onChange: (patch: Partial<AnimationSettings>) => void;
  onPreset: (id: PresetId) => void;
  showIntroFields?: boolean;
}) {
  const s = settings;
  const [saved, setSaved] = useState<SavedPreset[]>([]);
  const [showAllModes, setShowAllModes] = useState(false);
  const timingModes = modes?.length ? [...modes, ...TRANSPORT_MODES.filter((m) => !modes.includes(m))] : [...TRANSPORT_MODES];
  // Modes in use, plus any with a time already set, at least three rows.
  const shownModes = Math.max(3, modes?.length ?? 0, ...timingModes.map((m, i) => (settings.travelTime[m] != null ? i + 1 : 0)));
  const [savingPreset, setSavingPreset] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [musicErr, setMusicErr] = useState<string | null>(null);
  const musicRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.presets().then((r) => setSaved(r.presets)).catch(() => {});
  }, []);

  const uploadMusic = async (f: File | undefined) => {
    if (!f) return;
    setUploading(true);
    setMusicErr(null);
    try {
      const { url, name } = await api.upload(f);
      onChange({ music: { ...s.music, kind: "upload", url, name } });
    } catch (e) {
      setMusicErr(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-7">
      <Section title="Visual preset">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              onClick={() => onPreset(p.id)}
              className={`group relative overflow-hidden rounded-xl border p-3 text-left transition ${s.preset === p.id ? "border-brand/60 bg-brand/[0.06]" : "border-line bg-white hover:border-ink/20"}`}
            >
              <div className="mb-2 h-10 rounded-lg" style={{ background: `radial-gradient(circle at 70% 30%, ${p.swatch[1]}55, transparent 60%), ${p.swatch[0]}` }}>
                <svg viewBox="0 0 100 40" className="h-full w-full">
                  <path d="M8 30 Q 40 2 92 18" fill="none" stroke={p.swatch[1]} strokeWidth="2" strokeDasharray={p.id === "minimalist" ? "0" : "0"} />
                  <circle cx="8" cy="30" r="2.5" fill={p.swatch[1]} />
                  <circle cx="92" cy="18" r="2.5" fill={p.swatch[1]} />
                </svg>
              </div>
              <div className="text-sm font-medium text-ink">{p.name}</div>
              <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-ink/40">{p.tagline}</div>
              {s.preset === p.id && <Check className="absolute right-2 top-2 size-4 text-brand" />}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Map">
        <div className="grid grid-cols-5 gap-1.5">
          {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => (
            <button key={id} onClick={() => onChange({ mapStyle: id })} className={`rounded-lg border px-1 py-2 text-[11px] transition ${s.mapStyle === id ? "border-brand/60 bg-brand/10 text-brand" : "border-line text-muted hover:text-ink"}`}>
              {MAP_STYLES[id].name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Routes & markers">
        <div className="flex flex-wrap items-center gap-2">
          {ROUTE_COLORS.map((c) => (
            <button key={c} onClick={() => onChange({ routeColor: c })} className={`size-7 rounded-full border-2 transition ${s.routeColor === c ? "border-white scale-110" : "border-transparent"}`} style={{ background: c }} aria-label={`Route colour ${c}`} />
          ))}
          <label className="relative size-7 cursor-pointer overflow-hidden rounded-full border border-ink/20" title="Custom colour" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
            <input type="color" value={s.routeColor} onChange={(e) => onChange({ routeColor: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </div>
        <Slider label="Line width" value={s.routeWidth} min={1} max={6} step={0.2} format={(v) => v.toFixed(1)} onChange={(v) => onChange({ routeWidth: v })} />
        <Segmented<MarkerStyle> value={s.markerStyle} onChange={(v) => onChange({ markerStyle: v })} options={[["glow", "Glow"], ["ring", "Ring"], ["pin", "Pin"], ["dot", "Dot"]]} />
      </Section>

      <Section title="Camera">
        <Segmented<CameraStyle> value={s.camera} onChange={(v) => onChange({ camera: v })} options={[["dynamic", "Dynamic"], ["smooth", "Smooth"], ["static", "Static"]]} />
        <Slider label="Tilt" value={s.pitch} min={0} max={60} step={1} format={(v) => `${v}°`} onChange={(v) => onChange({ pitch: v })} />
      </Section>

      <Section title="Timing">
        <p className="text-xs text-muted">Seconds each trip takes on screen. Auto times it by distance. You can also set a single leg from the itinerary.</p>
        {timingModes.slice(0, showAllModes ? undefined : shownModes).map((m) => {
          const I = MODE_ICON[m];
          return (
            <DurationSlider key={m} icon={<I className="size-3.5 text-ink/60" />} label={`${TRANSPORT[m].label} trips`} value={s.travelTime[m]} range={TRAVEL_SECONDS} autoLabel="Auto"
              onChange={(sec) => { const next = { ...s.travelTime }; if (sec == null) delete next[m]; else next[m] = sec; onChange({ travelTime: next }); }} />
          );
        })}
        {!showAllModes && shownModes < timingModes.length && <button onClick={() => setShowAllModes(true)} className="text-xs font-semibold text-brand hover:underline">Set times for other transport</button>}
        <DurationSlider label="Time at each stop" value={s.stopTime} range={STOP_SECONDS} autoLabel="Auto" onChange={(sec) => onChange({ stopTime: sec })} />
        <Slider label="Overall speed" value={s.speed} min={0.5} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => onChange({ speed: v })} />
        {s.speed !== 1 && <p className="text-[11px] text-muted">At {s.speed.toFixed(2)}× every time above plays {s.speed > 1 ? "faster" : "slower"}: a 4 s flight lasts {formatSeconds(Math.round((4 / s.speed) * 10) / 10)}.</p>}
        {durationMs != null && durationMs > 0 && (
          <div className="flex items-center justify-between rounded-md bg-ink/[0.035] px-3 py-2 text-sm">
            <span className="text-muted">Video length</span>
            <span className="font-semibold tabular-nums">{formatSeconds(Math.round(durationMs / 1000))}</span>
          </div>
        )}
        {(Object.keys(s.travelTime).length > 0 || s.stopTime != null) && (
          <button onClick={() => onChange({ travelTime: {}, stopTime: undefined })} className="text-xs text-muted hover:text-ink">Reset all times to Auto</button>
        )}
      </Section>

      <Section title="Typography">
        <Segmented<FontId> value={s.font} onChange={(v) => onChange({ font: v })} options={[["serif", "Editorial"], ["sans", "Modern"], ["mono", "Technical"]]} />
      </Section>

      <Section title="On screen">
        <div className="divide-y divide-line">
          <Toggle label="City labels" checked={s.showLabels} onChange={(v) => onChange({ showLabels: v })} />
          <Toggle label="Country flags" checked={s.showFlags} onChange={(v) => onChange({ showFlags: v })} />
          <Toggle label="Dates" checked={s.showDates} onChange={(v) => onChange({ showDates: v })} />
          <Toggle label="Photos & memories" checked={s.showMemories} onChange={(v) => onChange({ showMemories: v })} />
          <Toggle label="Transport icons" checked={s.showIcons} onChange={(v) => onChange({ showIcons: v })} />
          <Toggle label="Routes" checked={s.showRoutes} onChange={(v) => onChange({ showRoutes: v })} />
          <Toggle label="Statistics screen" checked={s.showStats} onChange={(v) => onChange({ showStats: v })} />
          <Toggle label="Intro title" checked={s.intro} onChange={(v) => onChange({ intro: v })} />
          <Toggle label="Outro" checked={s.outro} onChange={(v) => onChange({ outro: v })} />
        </div>
        {showIntroFields && s.intro && (
          <div className="space-y-2">
            <input className="field" placeholder="Intro title (defaults to journey title)" value={s.introTitle ?? ""} maxLength={80} onChange={(e) => onChange({ introTitle: e.target.value || undefined })} />
            <input className="field" placeholder="Subtitle" value={s.introSubtitle ?? ""} maxLength={120} onChange={(e) => onChange({ introSubtitle: e.target.value || undefined })} />
          </div>
        )}
      </Section>

      <Section title="Music">
        <Segmented value={s.music.kind} onChange={(kind) => onChange({ music: { ...s.music, kind } })} options={[["none", "None"], ["ambient", "Ambient"], ["upload", "Your track"]]} />
        {s.music.kind === "ambient" && <p className="text-[11px] text-ink/40">Wayline generates an ambient track that matches your video’s length. You don’t need a license for it.</p>}
        {s.music.kind === "upload" && (
          <div className="flex items-center gap-2">
            <button className="btn-ghost h-9 flex-1 justify-start truncate text-xs" onClick={() => musicRef.current?.click()}>
              {uploading ? <Loader2 className="size-3.5 animate-spin" /> : s.music.url ? <Music className="size-3.5" /> : <Upload className="size-3.5" />}
              <span className="truncate">{s.music.name ?? "Upload MP3, M4A, WAV or OGG"}</span>
            </button>
            <input ref={musicRef} type="file" accept="audio/mpeg,audio/mp4,audio/x-m4a,audio/aac,audio/wav,audio/ogg" hidden onChange={(e) => uploadMusic(e.target.files?.[0])} />
          </div>
        )}
        {musicErr && <p className="text-[11px] text-red-300">{musicErr}</p>}
        {s.music.kind !== "none" && <Slider label="Volume" value={s.music.volume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onChange({ music: { ...s.music, volume: v } })} />}
      </Section>

      <Section title="Saved presets">
        <div className="space-y-1.5">
          {saved.map((p) => (
            <div key={p.id} className="flex items-center gap-2 rounded-lg bg-ink/[0.035] px-2 py-1.5">
              <span className="size-3 rounded-full" style={{ background: p.settings.routeColor }} />
              <button className="flex-1 truncate text-left text-sm text-ink/80 hover:text-ink" onClick={() => onChange({ ...p.settings, introTitle: s.introTitle, introSubtitle: s.introSubtitle })}>
                {p.name}
              </button>
              <button
                className="rounded p-1 text-ink/40 hover:text-red-300"
                onClick={() => api.deletePreset(p.id).then(() => setSaved(saved.filter((x) => x.id !== p.id)))}
                aria-label={`Delete preset ${p.name}`}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
          <button
            className="btn-ghost w-full text-xs"
            disabled={savingPreset}
            onClick={async () => {
              const name = window.prompt("Name this style preset");
              if (!name) return;
              setSavingPreset(true);
              try {
                const { preset } = await api.savePreset(name, s);
                setSaved([preset, ...saved]);
              } finally {
                setSavingPreset(false);
              }
            }}
          >
            <Save className="size-3.5" /> Save current style as preset
          </button>
        </div>
      </Section>
    </div>
  );
}
