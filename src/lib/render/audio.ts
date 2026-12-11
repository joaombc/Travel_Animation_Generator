"use client";
import type { MusicSettings } from "../types.ts";

export const SAMPLE_RATE = 48000;

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12);

/**
 * Deterministic generated ambient soundtrack: slow evolving pads over a
 * four-chord progression. No licensing issues, identical in preview and export.
 */
async function renderAmbient(seconds: number): Promise<AudioBuffer> {
  const len = Math.ceil(seconds * SAMPLE_RATE);
  const ctx = new OfflineAudioContext(2, len, SAMPLE_RATE);
  const master = ctx.createGain();
  master.gain.value = 0.22;
  const lp = ctx.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1800;
  lp.Q.value = 0.4;
  const delay = ctx.createDelay(2);
  delay.delayTime.value = 0.42;
  const fb = ctx.createGain();
  fb.gain.value = 0.35;
  delay.connect(fb).connect(delay);
  lp.connect(master);
  lp.connect(delay);
  delay.connect(master);
  master.connect(ctx.destination);

  // Cmaj9 – Am9 – Fmaj7#11 – G6/9 voicings
  const chords = [
    [48, 55, 59, 62, 64],
    [45, 52, 55, 59, 60],
    [41, 48, 52, 57, 59],
    [43, 50, 54, 57, 62],
  ];
  const bar = 6;
  for (let t0 = 0, i = 0; t0 < seconds; t0 += bar, i++) {
    const chord = chords[i % chords.length];
    chord.forEach((note, k) => {
      for (const detune of [-6, 5]) {
        const osc = ctx.createOscillator();
        osc.type = k === 0 ? "sine" : "triangle";
        osc.frequency.value = midi(note);
        osc.detune.value = detune;
        const g = ctx.createGain();
        const peak = (k === 0 ? 0.32 : 0.12) / 2;
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(peak, t0 + 2.2);
        g.gain.linearRampToValueAtTime(peak * 0.8, t0 + bar - 0.5);
        g.gain.linearRampToValueAtTime(0, t0 + bar + 1.8);
        const pan = ctx.createStereoPanner();
        pan.pan.value = ((k % 3) - 1) * 0.45 + detune / 30;
        osc.connect(g).connect(pan).connect(lp);
        osc.start(t0);
        osc.stop(Math.min(seconds, t0 + bar + 2));
      }
    });
    // A soft high "sparkle" note on every bar for motion.
    const sp = ctx.createOscillator();
    sp.type = "sine";
    sp.frequency.value = midi(chord[4] + 12);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0, t0 + 1);
    sg.gain.linearRampToValueAtTime(0.05, t0 + 1.05);
    sg.gain.exponentialRampToValueAtTime(0.0001, t0 + 4);
    sp.connect(sg).connect(lp);
    sp.start(t0 + 1);
    sp.stop(Math.min(seconds, t0 + 4.2));
  }
  return ctx.startRendering();
}

const decoded = new Map<string, Promise<AudioBuffer>>();

async function decodeUrl(url: string): Promise<AudioBuffer> {
  let p = decoded.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => {
        if (!r.ok) throw new Error("Could not load music");
        return r.arrayBuffer();
      })
      .then((buf) => new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(buf));
    decoded.set(url, p);
    p.catch(() => decoded.delete(url));
  }
  return p;
}

/**
 * Final soundtrack for a given duration: source music looped/trimmed to
 * length, with volume and fade in/out applied. Used by both preview and export.
 */
export async function buildSoundtrack(music: MusicSettings, durationMs: number): Promise<AudioBuffer | null> {
  if (music.kind === "none") return null;
  const seconds = Math.max(1, durationMs / 1000);
  const src = music.kind === "upload" && music.url ? await decodeUrl(music.url) : await renderAmbient(seconds + 2);
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * SAMPLE_RATE), SAMPLE_RATE);
  const node = ctx.createBufferSource();
  node.buffer = src;
  node.loop = src.duration < seconds;
  const g = ctx.createGain();
  const v = Math.max(0, Math.min(1, music.volume));
  g.gain.setValueAtTime(0, 0);
  g.gain.linearRampToValueAtTime(v, Math.min(1.2, seconds / 4));
  g.gain.setValueAtTime(v, Math.max(0, seconds - 2.5));
  g.gain.linearRampToValueAtTime(0, seconds);
  node.connect(g).connect(ctx.destination);
  node.start(0);
  return ctx.startRendering();
}

/** Plays a soundtrack in sync with the preview clock. */
export class SoundtrackPlayer {
  private ctx: AudioContext | null = null;
  private node: AudioBufferSourceNode | null = null;
  constructor(private buffer: AudioBuffer) {}

  play(fromMs: number, rate = 1) {
    this.stop();
    this.ctx ??= new AudioContext({ sampleRate: SAMPLE_RATE });
    void this.ctx.resume();
    const n = this.ctx.createBufferSource();
    n.buffer = this.buffer;
    n.playbackRate.value = rate;
    n.connect(this.ctx.destination);
    n.start(0, Math.max(0, fromMs / 1000));
    this.node = n;
  }

  stop() {
    try {
      this.node?.stop();
    } catch {
      /* already stopped */
    }
    this.node?.disconnect();
    this.node = null;
  }

  dispose() {
    this.stop();
    void this.ctx?.close();
    this.ctx = null;
  }
}
