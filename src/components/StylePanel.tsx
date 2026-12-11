"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Music, Save, Trash2, Upload } from "lucide-react";
import type { AnimationSettings, CameraStyle, FontId, MapStyleId, MarkerStyle, PresetId, SavedPreset } from "@/lib/types";
import { PRESETS, ROUTE_COLORS } from "@/lib/engine/presets";
import { MAP_STYLES } from "@/lib/render/mapStyles";
import { api } from "@/lib/api";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-2.5">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">{title}</h3>
      {children}
    </section>
  );
}

function Segmented<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
      {options.map(([v, label]) => (
        <button key={v} onClick={() => onChange(v)} className={`flex-1 rounded-lg px-2 py-1.5 text-xs transition ${value === v ? "bg-white/12 bg-white/10 text-white shadow" : "text-white/50 hover:text-white"}`}>
          {label}
        </button>
      ))}
    </div>
  );
}

function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-1 text-sm text-white/80">
      {label}
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 rounded-full transition ${checked ? "bg-gold" : "bg-white/15"}`}
      >
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow transition-all ${checked ? "left-[18px]" : "left-0.5"}`} />
      </button>
    </label>
  );
}

function Slider({ label, value, min, max, step, format, onChange }: { label: string; value: number; min: number; max: number; step: number; format: (v: number) => string; onChange: (v: number) => void }) {
  return (
    <label className="block text-sm text-white/80">
      <span className="flex justify-between">
        {label} <span className="font-mono text-xs text-white/50">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 w-full" />
    </label>
  );
}

export function StylePanel({ settings, onChange, onPreset, showIntroFields = true }: {
  settings: AnimationSettings;
  onChange: (patch: Partial<AnimationSettings>) => void;
  onPreset: (id: PresetId) => void;
  showIntroFields?: boolean;
}) {
  const s = settings;
  const [saved, setSaved] = useState<SavedPreset[]>([]);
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
              className={`group relative overflow-hidden rounded-xl border p-3 text-left transition ${s.preset === p.id ? "border-gold/60 bg-gold/[0.06]" : "border-white/10 bg-white/[0.03] hover:border-white/25"}`}
            >
              <div className="mb-2 h-10 rounded-lg" style={{ background: `radial-gradient(circle at 70% 30%, ${p.swatch[1]}55, transparent 60%), ${p.swatch[0]}` }}>
                <svg viewBox="0 0 100 40" className="h-full w-full">
                  <path d="M8 30 Q 40 2 92 18" fill="none" stroke={p.swatch[1]} strokeWidth="2" strokeDasharray={p.id === "minimalist" ? "0" : "0"} />
                  <circle cx="8" cy="30" r="2.5" fill={p.swatch[1]} />
                  <circle cx="92" cy="18" r="2.5" fill={p.swatch[1]} />
                </svg>
              </div>
              <div className="text-sm font-medium text-white">{p.name}</div>
              <div className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-white/45">{p.tagline}</div>
              {s.preset === p.id && <Check className="absolute right-2 top-2 size-4 text-gold" />}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Map">
        <div className="grid grid-cols-5 gap-1.5">
          {(Object.keys(MAP_STYLES) as MapStyleId[]).map((id) => (
            <button key={id} onClick={() => onChange({ mapStyle: id })} className={`rounded-lg border px-1 py-2 text-[11px] transition ${s.mapStyle === id ? "border-gold/60 bg-gold/10 text-gold" : "border-white/10 text-white/60 hover:text-white"}`}>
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
          <label className="relative size-7 cursor-pointer overflow-hidden rounded-full border border-white/20" title="Custom colour" style={{ background: "conic-gradient(red, yellow, lime, cyan, blue, magenta, red)" }}>
            <input type="color" value={s.routeColor} onChange={(e) => onChange({ routeColor: e.target.value })} className="absolute inset-0 cursor-pointer opacity-0" />
          </label>
        </div>
        <Slider label="Line width" value={s.routeWidth} min={1} max={6} step={0.2} format={(v) => v.toFixed(1)} onChange={(v) => onChange({ routeWidth: v })} />
        <Segmented<MarkerStyle> value={s.markerStyle} onChange={(v) => onChange({ markerStyle: v })} options={[["glow", "Glow"], ["ring", "Ring"], ["pin", "Pin"], ["dot", "Dot"]]} />
      </Section>

      <Section title="Camera & pacing">
        <Segmented<CameraStyle> value={s.camera} onChange={(v) => onChange({ camera: v })} options={[["dynamic", "Dynamic"], ["smooth", "Smooth"], ["static", "Static"]]} />
        <Slider label="Tilt" value={s.pitch} min={0} max={60} step={1} format={(v) => `${v}°`} onChange={(v) => onChange({ pitch: v })} />
        <Slider label="Speed" value={s.speed} min={0.5} max={2.5} step={0.05} format={(v) => `${v.toFixed(2)}×`} onChange={(v) => onChange({ speed: v })} />
      </Section>

      <Section title="Typography">
        <Segmented<FontId> value={s.font} onChange={(v) => onChange({ font: v })} options={[["serif", "Editorial"], ["sans", "Modern"], ["mono", "Technical"]]} />
      </Section>

      <Section title="On screen">
        <div className="divide-y divide-white/5">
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
        {s.music.kind === "ambient" && <p className="text-[11px] text-white/45">Wayline generates an ambient track that matches your video’s length. You don’t need a license for it.</p>}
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
            <div key={p.id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1.5">
              <span className="size-3 rounded-full" style={{ background: p.settings.routeColor }} />
              <button className="flex-1 truncate text-left text-sm text-white/80 hover:text-white" onClick={() => onChange({ ...p.settings, introTitle: s.introTitle, introSubtitle: s.introSubtitle })}>
                {p.name}
              </button>
              <button
                className="rounded p-1 text-white/30 hover:text-red-300"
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
