"use client";
import { Bike, Bus, Car, Footprints, Plane, Ship, Sparkles, TrainFront } from "lucide";
import type { TransportMode } from "../types.ts";

type IconNode = [string, Record<string, string | number>][];

const NODES: Record<TransportMode, IconNode> = {
  plane: Plane as unknown as IconNode,
  ship: Ship as unknown as IconNode,
  car: Car as unknown as IconNode,
  bus: Bus as unknown as IconNode,
  train: TrainFront as unknown as IconNode,
  bike: Bike as unknown as IconNode,
  walk: Footprints as unknown as IconNode,
  custom: Sparkles as unknown as IconNode,
};

function svgFor(node: IconNode, stroke: string, fill: string): string {
  const children = node
    .map(([tag, attrs]) => {
      const a = Object.entries(attrs)
        .filter(([k]) => k !== "key")
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(" ");
      return `<${tag} ${a}/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="${fill}" stroke="${stroke}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${children}</svg>`;
}

function loadSvg(svg: string): Promise<HTMLImageElement> {
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
}

const imageCache = new Map<string, Promise<HTMLImageElement>>();
const ready = new Map<string, HTMLImageElement>();

/** Loads (and caches) an image; resolves once decoded. Works for same-origin and data URLs. */
export function loadImage(src: string): Promise<HTMLImageElement> {
  let p = imageCache.get(src);
  if (!p) {
    p = new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.decoding = "async";
      img.onload = () => {
        ready.set(src, img);
        resolve(img);
      };
      img.onerror = () => reject(new Error(`Failed to load ${src.slice(0, 80)}`));
      img.src = src;
    });
    imageCache.set(src, p);
    p.catch(() => imageCache.delete(src));
  }
  return p;
}

/** Returns the image if already loaded, otherwise starts loading and returns null. */
export function imageIfReady(src: string): HTMLImageElement | null {
  const img = ready.get(src);
  if (img) return img;
  loadImage(src).catch(() => {});
  return null;
}

const iconKey = (mode: TransportMode, stroke: string, fill: string) => `icon:${mode}:${stroke}:${fill}`;
const iconReady = new Map<string, HTMLImageElement>();

export function vehicleIcon(mode: TransportMode, stroke: string, fill = "none"): HTMLImageElement | null {
  const k = iconKey(mode, stroke, fill);
  const hit = iconReady.get(k);
  if (hit) return hit;
  if (!imageCache.has(k)) {
    const p = loadSvg(svgFor(NODES[mode], stroke, fill)).then((img) => {
      iconReady.set(k, img);
      return img;
    });
    imageCache.set(k, p);
  }
  return null;
}

/** Ensure every icon and photo the timeline needs is decoded (used before export). */
export async function preloadAssets(opts: { modes: TransportMode[]; colors: [string, string][]; photos: string[] }) {
  const jobs: Promise<unknown>[] = [];
  for (const mode of new Set(opts.modes)) {
    for (const [stroke, fill] of opts.colors) {
      vehicleIcon(mode, stroke, fill);
      jobs.push(imageCache.get(iconKey(mode, stroke, fill))!);
    }
  }
  for (const p of opts.photos) jobs.push(loadImage(p).catch(() => null));
  await Promise.all(jobs);
}

export const FONT_STACKS = {
  sans: `"Inter Variable", "Inter", ui-sans-serif, system-ui, sans-serif`,
  serif: `"Playfair Display", "Iowan Old Style", Georgia, serif`,
  mono: `"JetBrains Mono", ui-monospace, "SF Mono", Menlo, monospace`,
} as const;

/** Make sure web fonts are available to canvas before drawing deterministic frames. */
export async function ensureFonts() {
  if (typeof document === "undefined" || !document.fonts) return;
  await Promise.all([
    document.fonts.load(`600 40px "Playfair Display"`),
    document.fonts.load(`italic 400 40px "Playfair Display"`),
    document.fonts.load(`500 40px "Inter Variable"`),
    document.fonts.load(`700 40px "Inter Variable"`),
    document.fonts.load(`500 40px "JetBrains Mono"`),
  ]).catch(() => {});
}
