"use client";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import type { Map as MLMap } from "maplibre-gl";
import { Maximize2, Minimize2, Pause, Play, RotateCcw, Volume2, VolumeX, X } from "lucide-react";
import type { AnimationSettings, Journey } from "@/lib/types";
import { buildTimeline, frameAt, staticFrame, type BuildOptions, type Frame, type Timeline } from "@/lib/engine/timeline";
import { applyCamera, createMap, drawSpace, mapProjector, setMapStyle } from "@/lib/render/mapAdapter";
import { renderFrame, renderStatic } from "@/lib/render/renderer";
import { ensureFonts } from "@/lib/render/assets";
import { MAP_STYLES } from "@/lib/render/mapStyles";
import { SoundtrackPlayer, buildSoundtrack } from "@/lib/render/audio";
import type { Aspect } from "@/lib/render/exporter";

export interface MapStageHandle {
  play(): void;
  pause(): void;
  flyTo(lngLat: [number, number], zoom?: number): void;
  fitAll(): void;
  timeline(): Timeline | null;
}

interface Props {
  journeys: Journey[];
  settings: AnimationSettings;
  build?: BuildOptions;
  /** "edit": free camera, all routes drawn. "play": cinematic playback. */
  mode: "edit" | "play";
  aspect?: Aspect | "fill";
  autoPlay?: boolean;
  onExit?: () => void;
  onStopClick?: (stopId: string) => void;
  className?: string;
}

const ASPECT_RATIO: Record<Aspect, number> = { "16:9": 16 / 9, "9:16": 9 / 16, "1:1": 1 };
const HANDLERS = ["scrollZoom", "boxZoom", "dragRotate", "dragPan", "keyboard", "doubleClickZoom", "touchZoomRotate"] as const;

function fmt(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export const MapStage = forwardRef<MapStageHandle, Props>(function MapStage(
  { journeys, settings, build, mode, aspect = "fill", autoPlay, onExit, onStopClick, className = "" },
  ref,
) {
  const outerRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mapEl = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLCanvasElement>(null);
  const spaceRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<MLMap | null>(null);
  const [ready, setReady] = useState(false);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [muted, setMuted] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [tileErrors, setTileErrors] = useState(0);
  const tRef = useRef(0);
  const frameRef = useRef<Frame | null>(null);
  const tlRef = useRef<Timeline | null>(null);
  const modeRef = useRef(mode);
  const soundRef = useRef<SoundtrackPlayer | null>(null);
  modeRef.current = mode;

  // ------------------------------------------------------------ layout
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const W = el.clientWidth, H = el.clientHeight;
      if (aspect === "fill" || mode === "edit") return setBox({ width: W, height: H });
      const r = ASPECT_RATIO[aspect];
      const w = Math.min(W, H * r);
      setBox({ width: Math.floor(w), height: Math.floor(w / r) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect, mode]);

  const timeline = useMemo(() => {
    if (!box.width || !box.height) return null;
    return buildTimeline(journeys, settings, box, build);
  }, [journeys, settings, box, build]);
  tlRef.current = timeline;

  // ------------------------------------------------------------ drawing
  const draw = useCallback(() => {
    const map = mapRef.current, canvas = overlayRef.current, tl = tlRef.current;
    if (!map || !canvas || !tl) return;
    const mc = map.getCanvas();
    const dpr = mc.width / (mc.clientWidth || 1);
    if (canvas.width !== mc.width || canvas.height !== mc.height) {
      canvas.width = mc.width;
      canvas.height = mc.height;
    }
    const ctx = canvas.getContext("2d")!;
    const proj = mapProjector(map, dpr);
    if (modeRef.current === "play" && frameRef.current) renderFrame(ctx, tl, frameRef.current, proj);
    else renderStatic(ctx, tl, staticFrame(tl), proj);
  }, []);

  // ------------------------------------------------------------ map lifecycle
  useEffect(() => {
    if (!mapEl.current) return;
    const map = createMap(mapEl.current, settings.mapStyle, { interactive: true });
    mapRef.current = map;
    if (process.env.NODE_ENV !== "production") (window as unknown as { __tagMap?: MLMap }).__tagMap = map;
    map.on("render", draw);
    map.on("load", () => setReady(true));
    map.on("error", (e) => {
      if ((e as { tile?: unknown }).tile || /tile/i.test(String(e.error?.message))) setTileErrors((n) => n + 1);
    });
    void ensureFonts().then(() => map.triggerRepaint());
    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const styleRef = useRef(settings.mapStyle);
  useEffect(() => {
    const map = mapRef.current;
    if (!map || styleRef.current === settings.mapStyle) return;
    styleRef.current = settings.mapStyle;
    setMapStyle(map, settings.mapStyle);
  }, [settings.mapStyle]);

  useEffect(() => {
    mapRef.current?.resize();
    const c = spaceRef.current;
    if (c && box.width) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = box.width * dpr;
      c.height = box.height * dpr;
      drawSpace(c.getContext("2d")!, settings.mapStyle, c.width, c.height);
    }
    mapRef.current?.triggerRepaint();
  }, [box, settings.mapStyle]);

  // Redraw static overlay whenever data changes in edit mode.
  useEffect(() => {
    mapRef.current?.triggerRepaint();
  }, [timeline]);

  // Interactivity per mode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    for (const h of HANDLERS) (mode === "edit" ? map[h].enable() : map[h].disable());
  }, [mode, ready]);

  // Fit to the journey when entering edit mode / first load.
  const fitAll = useCallback(() => {
    const map = mapRef.current, tl = tlRef.current;
    if (!map || !tl) return;
    const cam = tl.stops.length ? tl.overview : { center: [-30, 15] as [number, number], zoom: Math.log2(Math.min(box.width, box.height) / 512) + 1.2, pitch: 0, bearing: 0 };
    map.easeTo({ center: cam.center, zoom: cam.zoom, pitch: 0, bearing: 0, duration: 900 });
  }, [box]);

  const fittedOnce = useRef(false);
  useEffect(() => {
    if (!ready || !timeline || mode !== "edit") return;
    if (!fittedOnce.current) {
      fittedOnce.current = true;
      const c = timeline.overview;
      mapRef.current?.jumpTo({ center: c.center, zoom: c.zoom, pitch: 0, bearing: 0 });
    }
  }, [ready, timeline, mode]);

  // ------------------------------------------------------------ soundtrack
  const [soundtrack, setSoundtrack] = useState<AudioBuffer | null>(null);
  useEffect(() => {
    if (mode !== "play" || !timeline) return;
    let cancelled = false;
    const id = setTimeout(() => {
      buildSoundtrack(settings.music, timeline.duration)
        .then((buf) => !cancelled && setSoundtrack(buf))
        .catch(() => !cancelled && setSoundtrack(null));
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [mode, settings.music, timeline?.duration, timeline]);

  useEffect(() => {
    soundRef.current?.dispose();
    soundRef.current = soundtrack ? new SoundtrackPlayer(soundtrack) : null;
    if (soundRef.current && playing && !muted) soundRef.current.play(tRef.current);
    return () => soundRef.current?.dispose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [soundtrack]);

  useEffect(() => {
    if (playing && !muted) soundRef.current?.play(tRef.current);
    else soundRef.current?.stop();
  }, [playing, muted]);

  // ------------------------------------------------------------ playback loop
  const seek = useCallback((t: number) => {
    const tl = tlRef.current, map = mapRef.current;
    if (!tl || !map) return;
    tRef.current = Math.max(0, Math.min(tl.duration, t));
    const f = frameAt(tl, tRef.current);
    frameRef.current = f;
    applyCamera(map, f.camera);
    map.triggerRepaint();
    setTime(tRef.current);
  }, []);

  useEffect(() => {
    if (mode !== "play" || !playing) return;
    let raf = 0;
    let last = performance.now();
    let lastUi = 0;
    const tick = (now: number) => {
      const tl = tlRef.current;
      if (!tl) return;
      const dt = Math.min(100, now - last);
      last = now;
      const next = tRef.current + dt;
      if (next >= tl.duration) {
        seek(tl.duration);
        setPlaying(false);
        return;
      }
      tRef.current = next;
      const f = frameAt(tl, next);
      frameRef.current = f;
      if (mapRef.current) {
        applyCamera(mapRef.current, f.camera);
        mapRef.current.triggerRepaint();
      }
      if (now - lastUi > 100) {
        setTime(next);
        lastUi = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, playing, seek]);

  // Enter/leave play mode.
  useEffect(() => {
    if (!ready) return;
    if (mode === "play") {
      seek(0);
      if (autoPlay) setPlaying(true);
    } else {
      setPlaying(false);
      frameRef.current = null;
      mapRef.current?.triggerRepaint();
      fitAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, ready]);

  // Keep the current frame in sync if the timeline is rebuilt mid-playback (resize, settings).
  useEffect(() => {
    if (mode === "play" && timeline && !playing) seek(Math.min(tRef.current, timeline.duration));
  }, [timeline, mode, playing, seek]);

  useImperativeHandle(ref, () => ({
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    flyTo: (c, zoom) => mapRef.current?.flyTo({ center: c, zoom: zoom ?? Math.max(4, mapRef.current.getZoom()), duration: 1400, essential: true }),
    fitAll,
    timeline: () => tlRef.current,
  }), [fitAll]);

  // ------------------------------------------------------------ input
  const onClick = (e: React.MouseEvent) => {
    if (mode !== "edit" || !onStopClick || !mapRef.current || !tlRef.current) return;
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const x = e.clientX - rect.left, y = e.clientY - rect.top;
    const proj = mapProjector(mapRef.current, 1);
    let best: { id: string; d: number } | null = null;
    for (const s of tlRef.current.stops) {
      const p = proj.project(s.lngLat);
      if (!p.visible) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < 18 && (!best || d < best.d)) best = { id: s.id, d };
    }
    if (best) onStopClick(best.id);
  };

  const toggleFullscreen = () => {
    const el = outerRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen?.();
  };
  useEffect(() => {
    const h = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", h);
    return () => document.removeEventListener("fullscreenchange", h);
  }, []);

  useEffect(() => {
    if (mode !== "play") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (e.code === "Space") {
        e.preventDefault();
        setPlaying((p) => {
          if (!p && tlRef.current && tRef.current >= tlRef.current.duration) seek(0);
          return !p;
        });
      } else if (e.key === "Escape" && onExit && !document.fullscreenElement) onExit();
      else if (e.key === "ArrowRight") seek(tRef.current + 3000);
      else if (e.key === "ArrowLeft") seek(tRef.current - 3000);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, onExit, seek]);

  const duration = timeline?.duration ?? 0;
  const globe = MAP_STYLES[settings.mapStyle].globe;

  return (
    <div ref={outerRef} className={`relative grid h-full w-full place-items-center overflow-hidden bg-black ${className}`}>
      <div ref={stageRef} className="relative overflow-hidden" style={{ width: box.width || "100%", height: box.height || "100%" }} onClick={onClick}>
        <canvas ref={spaceRef} className="absolute inset-0 h-full w-full" style={{ opacity: globe ? 1 : 0 }} aria-hidden />
        <div ref={mapEl} style={{ position: "absolute", inset: 0 }} />
        <canvas ref={overlayRef} className="pointer-events-none absolute inset-0 h-full w-full" aria-hidden />
        {!ready && (
          <div className="absolute inset-0 grid place-items-center bg-ink">
            <div className="flex items-center gap-3 text-sm text-white/60">
              <span className="size-4 animate-spin rounded-full border-2 border-white/15 border-t-brand" /> Loading globe…
            </div>
          </div>
        )}
        {tileErrors > 8 && ready && mode === "edit" && (
          <div className="absolute bottom-3 left-3 rounded-full bg-black/60 px-3 py-1 text-[11px] text-white/70">Some map tiles didn’t load. Check your connection.</div>
        )}
      </div>

      {mode === "play" && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center p-3 md:p-5">
          <div className="glass-dark pointer-events-auto flex w-full max-w-3xl items-center gap-3 rounded-xl px-3 py-2 shadow-2xl">
            <button
              className="grid size-10 shrink-0 place-items-center rounded-full bg-brand text-white transition hover:bg-brand-hover"
              onClick={() => {
                if (!playing && tRef.current >= duration) seek(0);
                setPlaying(!playing);
              }}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? <Pause className="size-4" fill="currentColor" /> : <Play className="ml-0.5 size-4" fill="currentColor" />}
            </button>
            <button className="grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10" onClick={() => seek(0)} aria-label="Restart">
              <RotateCcw className="size-4" />
            </button>
            <span className="w-10 text-right font-mono text-[11px] tabular-nums text-white/60">{fmt(time)}</span>
            <div className="relative flex-1">
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-white/10">
                <div className="h-full rounded-full bg-brand" style={{ width: `${duration ? (time / duration) * 100 : 0}%` }} />
              </div>
              {timeline?.segments
                .filter((s) => s.kind === "dwell")
                .map((s) => (
                  <span key={s.t0} className="pointer-events-none absolute top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/50" style={{ left: `${(s.t0 / duration) * 100}%` }} />
                ))}
              <input
                type="range"
                min={0}
                max={duration}
                step={1}
                value={time}
                onChange={(e) => seek(Number(e.target.value))}
                className="relative w-full cursor-pointer opacity-0"
                aria-label="Seek"
              />
            </div>
            <span className="w-10 font-mono text-[11px] tabular-nums text-white/60">{fmt(duration)}</span>
            {settings.music.kind !== "none" && (
              <button className="grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10" onClick={() => setMuted(!muted)} aria-label={muted ? "Unmute" : "Mute"}>
                {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
              </button>
            )}
            <button className="grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10" onClick={toggleFullscreen} aria-label="Fullscreen">
              {fullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
            </button>
            {onExit && (
              <button className="grid size-8 place-items-center rounded-full text-white/70 hover:bg-white/10" onClick={onExit} aria-label="Exit preview">
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
