"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Download, Film, Loader2, Share2, X } from "lucide-react";
import type { AnimationSettings, Journey } from "@/lib/types";
import type { BuildOptions } from "@/lib/engine/timeline";
import {
  PLATFORMS, exportSupported, exportVideo, naturalDurationMs, outputSize, type Aspect, type ExportProgress, type Resolution,
} from "@/lib/render/exporter";

function slug(s: string) {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "journey";
}

export function ExportDialog({ open, onClose, journeys, settings, build, title }: {
  open: boolean;
  onClose: () => void;
  journeys: Journey[];
  settings: AnimationSettings;
  build: BuildOptions;
  title: string;
}) {
  const [platform, setPlatform] = useState("youtube");
  const [aspect, setAspect] = useState<Aspect>("16:9");
  const [res, setRes] = useState<Resolution>("1080p");
  const [fps, setFps] = useState(30);
  const [fit, setFit] = useState(false);
  const [target, setTarget] = useState(45);
  const [audio, setAudio] = useState(true);
  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<{ url: string; blob: Blob; hasAudio: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const startedAt = useRef(0);

  const natural = useMemo(() => (open ? naturalDurationMs(journeys, settings, build) : 0), [open, journeys, settings, build]);
  const speed = fit ? Math.max(0.25, Math.min(4, natural / (target * 1000))) : settings.speed;
  const finalSeconds = Math.round(natural / speed / 1000);
  const size = outputSize(aspect, res);
  const plat = PLATFORMS.find((p) => p.id === platform);
  const tooLong = plat?.maxSeconds && finalSeconds > plat.maxSeconds;

  useEffect(() => () => {
    if (result) URL.revokeObjectURL(result.url);
  }, [result]);

  const choosePlatform = (id: string) => {
    const p = PLATFORMS.find((x) => x.id === id)!;
    setPlatform(id);
    setAspect(p.aspect);
    if (p.maxSeconds) {
      setFit(true);
      setTarget(Math.min(p.maxSeconds, Math.max(15, Math.round(natural / settings.speed / 1000))));
    }
  };

  const start = async () => {
    setError(null);
    setResult(null);
    const ctl = new AbortController();
    abortRef.current = ctl;
    startedAt.current = performance.now();
    try {
      const out = await exportVideo({
        journeys,
        settings: { ...settings, speed },
        build,
        width: size.width,
        height: size.height,
        fps,
        includeAudio: audio,
        onProgress: setProgress,
        signal: ctl.signal,
      });
      setResult({ url: URL.createObjectURL(out.blob), blob: out.blob, hasAudio: out.hasAudio });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof Error ? e.message : "Export failed");
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  };

  const fileName = `${slug(title)}-${aspect.replace(":", "x")}-${res}.mp4`;
  const share = async () => {
    if (!result) return;
    const file = new File([result.blob], fileName, { type: "video/mp4" });
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title }).catch(() => {});
  };
  const canShareFiles = typeof navigator !== "undefined" && !!navigator.canShare && result
    ? navigator.canShare({ files: [new File([], "x.mp4", { type: "video/mp4" })] })
    : false;

  const pct = progress && progress.total ? progress.frame / progress.total : 0;
  const elapsed = progress ? (performance.now() - startedAt.current) / 1000 : 0;
  const eta = pct > 0.03 ? Math.round(elapsed / pct - elapsed) : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div
            initial={{ y: 20, opacity: 0, scale: 0.98 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            className="relative max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/10 bg-[#0c0f16] p-6 shadow-2xl scroll-thin"
            role="dialog"
            aria-modal="true"
            aria-label="Export video"
          >
            <button className="absolute right-4 top-4 rounded-full p-1.5 text-white/50 hover:bg-white/10 hover:text-white" onClick={() => { abortRef.current?.abort(); onClose(); }} aria-label="Close">
              <X className="size-4" />
            </button>
            <div className="mb-5 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-xl bg-gold/15 text-gold"><Film className="size-5" /></span>
              <div>
                <h2 className="font-display text-xl text-white">Export video</h2>
                <p className="text-xs text-white/50">Your browser draws each frame from the same timeline as the preview.</p>
              </div>
            </div>

            {!exportSupported() && (
              <div className="mb-4 flex gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-100">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" /> This browser does not support WebCodecs video encoding. Use a recent Chrome, Edge or Safari to export MP4.
              </div>
            )}

            {result ? (
              <div className="space-y-4">
                <video src={result.url} controls autoPlay className="max-h-[50dvh] w-full rounded-xl bg-black" />
                <div className="text-xs text-white/50">
                  {size.width}×{size.height} · {fps} fps · {(result.blob.size / 1e6).toFixed(1)} MB{!result.hasAudio && settings.music.kind !== "none" && audio ? " · audio unsupported in this browser, exported silent" : ""}
                </div>
                <div className="flex gap-2">
                  <a href={result.url} download={fileName} className="btn-primary flex-1"><Download className="size-4" /> Download MP4</a>
                  {canShareFiles && <button className="btn-ghost" onClick={share}><Share2 className="size-4" /> Share</button>}
                  <button className="btn-ghost" onClick={() => setResult(null)}>New export</button>
                </div>
              </div>
            ) : progress ? (
              <div className="space-y-4 py-4">
                <div className="flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2 text-white/80">
                    <Loader2 className="size-4 animate-spin text-gold" />
                    {progress.phase === "preparing" ? "Loading map & assets…" : progress.phase === "audio" ? "Rendering soundtrack…" : progress.phase === "finalizing" ? "Finalizing MP4…" : `Rendering frame ${progress.frame} of ${progress.total}`}
                  </span>
                  <span className="font-mono text-xs text-white/50">{Math.round(pct * 100)}%{eta != null ? ` · ~${eta}s left` : ""}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <motion.div className="h-full bg-gold" animate={{ width: `${pct * 100}%` }} transition={{ ease: "linear", duration: 0.2 }} />
                </div>
                <p className="text-xs text-white/40">Keep this tab open. Wayline waits for each frame’s map tiles to load, so rendering takes longer than the video runs.</p>
                <button className="btn-ghost w-full" onClick={() => abortRef.current?.abort()}>Cancel</button>
              </div>
            ) : (
              <div className="space-y-5">
                <div>
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-white/40">Made for</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {PLATFORMS.map((p) => (
                      <button key={p.id} onClick={() => choosePlatform(p.id)} className={`rounded-lg border px-2 py-2 text-xs transition ${platform === p.id ? "border-gold/60 bg-gold/10 text-gold" : "border-white/10 text-white/65 hover:text-white"}`}>
                        {p.name}
                        <span className="block text-[10px] text-white/35">{p.aspect}{p.maxSeconds ? ` · ≤${p.maxSeconds}s` : ""}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <label className="text-[11px] text-white/50">Aspect
                    <select className="field mt-1" value={aspect} onChange={(e) => setAspect(e.target.value as Aspect)}>
                      <option value="16:9">16:9 Landscape</option>
                      <option value="9:16">9:16 Portrait</option>
                      <option value="1:1">1:1 Square</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-white/50">Resolution
                    <select className="field mt-1" value={res} onChange={(e) => setRes(e.target.value as Resolution)}>
                      <option value="1080p">1080p</option>
                      <option value="4k">4K</option>
                    </select>
                  </label>
                  <label className="text-[11px] text-white/50">Frame rate
                    <select className="field mt-1" value={fps} onChange={(e) => setFps(Number(e.target.value))}>
                      <option value={30}>30 fps</option>
                      <option value={60}>60 fps</option>
                    </select>
                  </label>
                </div>
                <div className="rounded-xl bg-white/[0.03] p-3">
                  <label className="flex items-center justify-between text-sm text-white/80">
                    <span>Fit to a target length</span>
                    <input type="checkbox" className="accent-[#f5c46b]" checked={fit} onChange={(e) => setFit(e.target.checked)} />
                  </label>
                  {fit && (
                    <input type="range" min={10} max={180} value={target} onChange={(e) => setTarget(Number(e.target.value))} className="mt-2 w-full" aria-label="Target seconds" />
                  )}
                  <div className="mt-1 text-xs text-white/50">
                    Length: <span className="text-white">{finalSeconds}s</span> · playback speed {speed.toFixed(2)}×
                    {tooLong && <span className="text-amber-300"> · longer than {plat?.name}'s {plat?.maxSeconds}s limit</span>}
                  </div>
                </div>
                <label className="flex items-center justify-between text-sm text-white/80">
                  <span>Include music {settings.music.kind === "none" && <span className="text-white/40">(none selected)</span>}</span>
                  <input type="checkbox" className="accent-[#f5c46b]" checked={audio} disabled={settings.music.kind === "none"} onChange={(e) => setAudio(e.target.checked)} />
                </label>
                {res === "4k" && <p className="text-[11px] text-white/45">4K takes 3 to 4 times as long to render as 1080p.</p>}
                {error && <div className="rounded-lg border border-red-400/30 bg-red-500/10 p-3 text-sm text-red-200">{error}</div>}
                <button className="btn-primary h-11 w-full" disabled={!exportSupported() || journeys.every((j) => j.stops.length < 2)} onClick={start}>
                  <Film className="size-4" /> Render {size.width}×{size.height} MP4
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
