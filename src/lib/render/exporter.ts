"use client";
/**
 * Deterministic MP4 export.
 *
 * Instead of recording the screen, every frame is computed from the same
 * pure timeline the preview uses: for frame i we set the camera for
 * t = i / fps, wait until every map tile is loaded, composite the map and the
 * overlay renderer into one canvas, and hand that bitmap to a hardware H.264
 * encoder (WebCodecs). Audio is rendered offline and encoded as AAC. The
 * result is muxed into an MP4 container in memory.
 */
import { ArrayBufferTarget, Muxer } from "mp4-muxer";
import type { AnimationSettings, Journey } from "../types.ts";
import { buildTimeline, frameAt, type BuildOptions } from "../engine/timeline.ts";
import { MAP_STYLES } from "./mapStyles.ts";
import { applyCamera, createMap, drawSpace, mapProjector } from "./mapAdapter.ts";
import { renderFrame } from "./renderer.ts";
import { ensureFonts, preloadAssets } from "./assets.ts";
import { SAMPLE_RATE, buildSoundtrack } from "./audio.ts";

export type Aspect = "16:9" | "9:16" | "1:1";
export type Resolution = "1080p" | "4k";

export interface PlatformPreset {
  id: string;
  name: string;
  aspect: Aspect;
  /** Recommended maximum length in seconds, if the platform has one. */
  maxSeconds?: number;
}

export const PLATFORMS: PlatformPreset[] = [
  { id: "youtube", name: "YouTube", aspect: "16:9" },
  { id: "shorts", name: "YouTube Shorts", aspect: "9:16", maxSeconds: 60 },
  { id: "reels", name: "Instagram Reels", aspect: "9:16", maxSeconds: 90 },
  { id: "stories", name: "Instagram Stories", aspect: "9:16", maxSeconds: 60 },
  { id: "tiktok", name: "TikTok", aspect: "9:16", maxSeconds: 180 },
  { id: "square", name: "Square post", aspect: "1:1" },
];

export function outputSize(aspect: Aspect, res: Resolution): { width: number; height: number } {
  const short = res === "4k" ? 2160 : 1080;
  const long = res === "4k" ? 3840 : 1920;
  if (aspect === "16:9") return { width: long, height: short };
  if (aspect === "9:16") return { width: short, height: long };
  return { width: short, height: short };
}

/** CSS-pixel viewport the timeline is laid out in for a given output size. */
export function layoutViewport(width: number, height: number) {
  return { width: width / 2, height: height / 2, pixelRatio: 2 };
}

export interface ExportProgress {
  phase: "preparing" | "audio" | "rendering" | "finalizing";
  frame: number;
  total: number;
}

export interface ExportRequest {
  journeys: Journey[];
  settings: AnimationSettings;
  build: BuildOptions;
  width: number;
  height: number;
  fps: number;
  includeAudio: boolean;
  onProgress?: (p: ExportProgress) => void;
  signal?: AbortSignal;
}

export function exportSupported(): boolean {
  return typeof window !== "undefined" && "VideoEncoder" in window && "VideoFrame" in window;
}

async function pickVideoCodec(width: number, height: number, fps: number, bitrate: number): Promise<VideoEncoderConfig> {
  // High profile at increasing levels; 5.1/5.2 for 4K.
  const candidates = width * height > 1920 * 1088
    ? ["avc1.640033", "avc1.640034", "avc1.4d0033"]
    : ["avc1.640028", "avc1.64002a", "avc1.4d0028", "avc1.42e028"];
  for (const codec of candidates) {
    const cfg: VideoEncoderConfig = { codec, width, height, bitrate, framerate: fps, latencyMode: "quality", avc: { format: "avc" } };
    const res = await VideoEncoder.isConfigSupported(cfg).catch(() => null);
    if (res?.supported) return cfg;
  }
  throw new Error(`This browser cannot encode H.264 at ${width}×${height}. Try 1080p or a Chromium-based browser.`);
}

async function pickAudioCodec(): Promise<AudioEncoderConfig | null> {
  if (!("AudioEncoder" in window)) return null;
  const cfg: AudioEncoderConfig = { codec: "mp4a.40.2", sampleRate: SAMPLE_RATE, numberOfChannels: 2, bitrate: 192_000 };
  const res = await AudioEncoder.isConfigSupported(cfg).catch(() => null);
  return res?.supported ? cfg : null;
}

function settle(map: import("maplibre-gl").Map, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Export cancelled", "AbortError"));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve();
    };
    // Never hang forever on a tile that fails to load.
    const timer = setTimeout(finish, 6000);
    map.once("idle", finish);
    map.triggerRepaint();
  });
}

export async function exportVideo(req: ExportRequest): Promise<{ blob: Blob; durationMs: number; hasAudio: boolean }> {
  const { width, height, fps, signal } = req;
  const report = (p: ExportProgress) => req.onProgress?.(p);
  if (!exportSupported()) throw new Error("Video export needs WebCodecs (Chrome, Edge, or Safari 17+).");
  report({ phase: "preparing", frame: 0, total: 0 });

  const vp = layoutViewport(width, height);
  const tl = buildTimeline(req.journeys, req.settings, { width: vp.width, height: vp.height }, req.build);
  const total = Math.ceil((tl.duration / 1000) * fps);

  const host = document.createElement("div");
  host.style.cssText = `position:fixed;left:-${vp.width + 200}px;top:0;width:${vp.width}px;height:${vp.height}px;pointer-events:none;`;
  document.body.appendChild(host);
  const map = createMap(host, req.settings.mapStyle, {
    interactive: false,
    pixelRatio: vp.pixelRatio,
    preserveDrawingBuffer: true,
    center: tl.overview.center,
    zoom: tl.overview.zoom,
  });

  let encoder: VideoEncoder | null = null;
  let audioEncoder: AudioEncoder | null = null;
  try {
    await new Promise<void>((resolve, reject) => {
      map.once("load", () => resolve());
      map.once("error", (e) => reject(e.error ?? new Error("Map failed to load")));
    });
    await ensureFonts();
    await preloadAssets({
      modes: tl.legs.map((l) => l.mode),
      colors: [["rgba(0,0,0,0.35)", "#ffffff"], ["#111111", "none"], ["#ffffff", "none"]],
      photos: tl.stops.filter((s) => s.photo).map((s) => s.photo!),
    });

    const videoCfg = await pickVideoCodec(width, height, fps, width * height > 1920 * 1088 ? 40_000_000 : 14_000_000);
    let soundtrack: AudioBuffer | null = null;
    let audioCfg: AudioEncoderConfig | null = null;
    if (req.includeAudio && req.settings.music.kind !== "none") {
      report({ phase: "audio", frame: 0, total });
      audioCfg = await pickAudioCodec();
      if (audioCfg) soundtrack = await buildSoundtrack(req.settings.music, tl.duration);
    }

    const muxer = new Muxer({
      target: new ArrayBufferTarget(),
      video: { codec: "avc", width, height, frameRate: fps },
      audio: soundtrack ? { codec: "aac", numberOfChannels: 2, sampleRate: SAMPLE_RATE } : undefined,
      fastStart: "in-memory",
      firstTimestampBehavior: "offset",
    });

    let encodeError: Error | null = null;
    encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => (encodeError = e as Error),
    });
    encoder.configure(videoCfg);

    const out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    const octx = out.getContext("2d", { alpha: false })!;
    const overlay = document.createElement("canvas");
    overlay.width = width;
    overlay.height = height;
    const ovctx = overlay.getContext("2d")!;
    const globe = MAP_STYLES[req.settings.mapStyle].globe;
    const space = document.createElement("canvas");
    space.width = width;
    space.height = height;
    drawSpace(space.getContext("2d")!, req.settings.mapStyle, width, height);

    for (let i = 0; i < total; i++) {
      if (signal?.aborted) throw new DOMException("Export cancelled", "AbortError");
      if (encodeError) throw encodeError;
      const t = (i * 1000) / fps;
      const frame = frameAt(tl, t);
      applyCamera(map, frame.camera);
      await settle(map, signal);
      const mapCanvas = map.getCanvas();
      if (globe) octx.drawImage(space, 0, 0);
      octx.drawImage(mapCanvas, 0, 0, width, height);
      renderFrame(ovctx, tl, frame, { ...mapProjector(map, vp.pixelRatio), width, height });
      octx.drawImage(overlay, 0, 0);
      const vf = new VideoFrame(out, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(vf, { keyFrame: i % (fps * 2) === 0 });
      vf.close();
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4));
      if (i % 3 === 0) report({ phase: "rendering", frame: i + 1, total });
    }
    report({ phase: "finalizing", frame: total, total });
    await encoder.flush();

    if (soundtrack && audioCfg) {
      audioEncoder = new AudioEncoder({
        output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
        error: (e) => (encodeError = e as Error),
      });
      audioEncoder.configure(audioCfg);
      const chunk = 4096;
      const L = soundtrack.getChannelData(0);
      const R = soundtrack.numberOfChannels > 1 ? soundtrack.getChannelData(1) : L;
      const limit = Math.min(soundtrack.length, Math.ceil((total / fps) * SAMPLE_RATE));
      for (let off = 0; off < limit; off += chunk) {
        const n = Math.min(chunk, limit - off);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(off, off + n), 0);
        data.set(R.subarray(off, off + n), n);
        const ad = new AudioData({ format: "f32-planar", sampleRate: SAMPLE_RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((off / SAMPLE_RATE) * 1e6), data });
        audioEncoder.encode(ad);
        ad.close();
      }
      await audioEncoder.flush();
    }
    if (encodeError) throw encodeError;
    muxer.finalize();
    const blob = new Blob([muxer.target.buffer], { type: "video/mp4" });
    return { blob, durationMs: (total / fps) * 1000, hasAudio: !!soundtrack };
  } finally {
    try { encoder?.close(); } catch { /* closed */ }
    try { audioEncoder?.close(); } catch { /* closed */ }
    map.remove();
    host.remove();
  }
}

/** Natural duration of a program at speed 1, for "fit to N seconds" controls. */
export function naturalDurationMs(journeys: Journey[], settings: AnimationSettings, build: BuildOptions): number {
  return buildTimeline(journeys, { ...settings, speed: 1 }, { width: 960, height: 540 }, build).duration;
}
