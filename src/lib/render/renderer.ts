"use client";
/**
 * Canvas 2D renderer for everything drawn on top of the basemap: routes,
 * markers, labels, vehicles, cards and statistics. The same function draws
 * the live preview and every exported video frame, so they always match.
 */
import type { LngLat, TransportMode } from "../types.ts";
import type { Frame, PLeg, PStop, Timeline } from "../engine/timeline.ts";
import { formatDate } from "../engine/timeline.ts";
import { pointAlong } from "../geo/sphere.ts";
import { TRANSPORT } from "../transport.ts";
import { clamp01, easeOutCubic, lerp } from "../engine/easing.ts";
import { FONT_STACKS, imageIfReady, vehicleIcon } from "./assets.ts";

export interface Projected {
  x: number;
  y: number;
  visible: boolean;
}

export interface Projector {
  /** Canvas size in device pixels. */
  width: number;
  height: number;
  project(p: LngLat): Projected;
}

const BODY = FONT_STACKS.sans;

function headFont(tl: Timeline) {
  return FONT_STACKS[tl.settings.font];
}

function rgba(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function isLight(hex: string): boolean {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/(.)/g, "$1$1") : h, 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

function setSpacing(ctx: CanvasRenderingContext2D, px: number) {
  const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
  if ("letterSpacing" in c) c.letterSpacing = `${px}px`;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom;
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxW && cur) {
      lines.push(cur);
      cur = w;
      if (lines.length === maxLines) break;
    } else cur = test;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…";
  }
  return lines;
}

// ---------------------------------------------------------------- routes

function tracePartial(ctx: CanvasRenderingContext2D, proj: Projector, leg: PLeg, progress: number): Projected | null {
  const total = leg.cum[leg.cum.length - 1];
  const target = progress * total;
  let pen = false;
  let last: Projected | null = null;
  const jump = proj.width * 0.5;
  ctx.beginPath();
  const visit = (p: LngLat) => {
    const q = proj.project(p);
    if (!q.visible) {
      pen = false;
      last = null;
      return;
    }
    if (pen && last && Math.abs(q.x - last.x) > jump) pen = false;
    if (pen) ctx.lineTo(q.x, q.y);
    else ctx.moveTo(q.x, q.y);
    pen = true;
    last = q;
  };
  for (let i = 0; i < leg.coords.length; i++) {
    if (leg.cum[i] <= target) visit(leg.coords[i]);
    else {
      const prev = leg.coords[i - 1];
      const seg = leg.cum[i] - leg.cum[i - 1];
      const t = seg > 0 ? (target - leg.cum[i - 1]) / seg : 0;
      visit([lerp(prev[0], leg.coords[i][0], t), lerp(prev[1], leg.coords[i][1], t)]);
      break;
    }
  }
  return last;
}

function drawRoutes(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, proj: Projector, u: number) {
  const s = tl.settings;
  if (!s.showRoutes) return;
  const w = Math.max(1, s.routeWidth * u * 0.12);
  const glow = s.preset === "cinematic" || s.preset === "flight-tracker" || s.markerStyle === "glow";
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const leg of tl.legs) {
    const p = frame.legProgress[leg.index];
    if (p <= 0) continue;
    const meta = TRANSPORT[leg.mode];
    let dash = meta.dash;
    if (leg.source === "illustrative" && meta.roadProfile) dash = [2.5, 2];
    const active = frame.vehicle?.leg.index === leg.index;
    if (glow) {
      ctx.save();
      ctx.strokeStyle = rgba(s.routeColor, active ? 0.35 : 0.22);
      ctx.lineWidth = w * 3.2;
      ctx.shadowColor = rgba(s.routeColor, 0.8);
      ctx.shadowBlur = w * 4;
      ctx.setLineDash([]);
      tracePartial(ctx, proj, leg, p);
      ctx.stroke();
      ctx.restore();
    }
    ctx.strokeStyle = s.routeColor;
    ctx.globalAlpha = leg.source === "illustrative" && meta.roadProfile ? 0.8 : 1;
    ctx.lineWidth = w;
    ctx.setLineDash(dash.map((d) => d * w * 1.6));
    tracePartial(ctx, proj, leg, p);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- markers

function drawMarkers(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, proj: Projector, u: number) {
  const s = tl.settings;
  const labelBoxes: [number, number, number, number][] = [];
  const font = headFont(tl);
  const light = isLight(s.routeColor) || s.mapStyle !== "flat";
  for (const stop of tl.stops) {
    const a = frame.stopAlpha[stop.index];
    if (a <= 0) continue;
    const q = proj.project(stop.lngLat);
    if (!q.visible) continue;
    const active = frame.activeStop === stop.index;
    const r = (stop.kind === "layover" ? 0.55 : 0.85) * u * (active ? 1.25 : 1);
    ctx.globalAlpha = a;
    if (active) {
      // Deterministic pulse driven by timeline time.
      for (let k = 0; k < 2; k++) {
        const ph = ((frame.t / 1400 + k * 0.5) % 1 + 1) % 1;
        ctx.beginPath();
        ctx.arc(q.x, q.y, r * (1.2 + ph * 3.2), 0, Math.PI * 2);
        ctx.strokeStyle = rgba(s.routeColor, (1 - ph) * 0.7 * a);
        ctx.lineWidth = u * 0.18;
        ctx.stroke();
      }
    }
    switch (s.markerStyle) {
      case "glow": {
        const g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r * 3.2);
        g.addColorStop(0, rgba(s.routeColor, 0.55));
        g.addColorStop(1, rgba(s.routeColor, 0));
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(q.x, q.y, r * 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
        break;
      }
      case "ring": {
        ctx.beginPath();
        ctx.arc(q.x, q.y, r * 1.15, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0,0,0,0.55)";
        ctx.fill();
        ctx.lineWidth = u * 0.28;
        ctx.strokeStyle = s.routeColor;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(q.x, q.y, r * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = s.routeColor;
        ctx.fill();
        break;
      }
      case "pin": {
        const h = r * 3;
        ctx.beginPath();
        ctx.moveTo(q.x, q.y);
        ctx.bezierCurveTo(q.x - r * 1.6, q.y - h * 0.55, q.x - r * 1.3, q.y - h * 1.1, q.x, q.y - h * 1.1);
        ctx.bezierCurveTo(q.x + r * 1.3, q.y - h * 1.1, q.x + r * 1.6, q.y - h * 0.55, q.x, q.y);
        ctx.fillStyle = s.routeColor;
        ctx.shadowColor = "rgba(0,0,0,0.4)";
        ctx.shadowBlur = u * 0.6;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.beginPath();
        ctx.arc(q.x, q.y - h * 0.72, r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = isLight(s.routeColor) ? "#111" : "#fff";
        ctx.fill();
        break;
      }
      default: {
        ctx.beginPath();
        ctx.arc(q.x, q.y, r * 0.8, 0, Math.PI * 2);
        ctx.fillStyle = s.routeColor;
        ctx.fill();
        if (stop.kind === "layover") {
          ctx.beginPath();
          ctx.arc(q.x, q.y, r * 0.4, 0, Math.PI * 2);
          ctx.fillStyle = "#fff";
          ctx.fill();
        }
      }
    }

    if (s.showLabels) {
      const size = (stop.kind === "layover" ? 1.55 : 1.85) * u;
      ctx.font = `${s.font === "serif" ? 600 : 600} ${size}px ${s.font === "mono" ? font : BODY}`;
      setSpacing(ctx, s.font === "mono" ? 0 : size * 0.02);
      const text = `${s.showFlags && stop.flag ? stop.flag + " " : ""}${stop.name}`;
      const tw = ctx.measureText(text).width;
      const lx = q.x + r * 2.1;
      const ly = q.y + size * 0.35;
      const box: [number, number, number, number] = [lx - 4, ly - size, lx + tw + 4, ly + size * 0.3];
      const hit = !active && labelBoxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]));
      if (!hit) {
        labelBoxes.push(box);
        ctx.lineWidth = size * 0.28;
        ctx.strokeStyle = light ? "rgba(0,0,0,0.75)" : "rgba(255,255,255,0.85)";
        ctx.fillStyle = light ? "#fff" : "#111";
        ctx.strokeText(text, lx, ly);
        ctx.fillText(text, lx, ly);
      }
      setSpacing(ctx, 0);
    }
    ctx.globalAlpha = 1;
  }
}

// ---------------------------------------------------------------- vehicle

function drawVehicle(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, proj: Projector, u: number) {
  const v = frame.vehicle;
  if (!v || !tl.settings.showIcons || v.alpha <= 0) return;
  const q = proj.project(v.point);
  if (!q.visible) return;
  const s = tl.settings;
  const meta = TRANSPORT[v.leg.mode as TransportMode];
  const size = u * (v.leg.mode === "plane" ? 4.4 : 3.6);
  ctx.save();
  ctx.globalAlpha = v.alpha;
  ctx.translate(q.x, q.y);
  if (meta.rotates) {
    // Heading on screen, measured from the projected path so it is correct on the globe and with map bearing.
    const prog = frame.legProgress[v.leg.index];
    const ahead = pointAlong(v.leg.coords, v.leg.cum, Math.min(1, prog + 0.004)).point;
    const behind = pointAlong(v.leg.coords, v.leg.cum, Math.max(0, prog - 0.004)).point;
    const a = proj.project(behind), b = proj.project(ahead);
    const ang = Math.atan2(b.x - a.x, -(b.y - a.y));
    ctx.rotate(ang - (meta.iconHeading * Math.PI) / 180);
    const img = vehicleIcon(v.leg.mode, "rgba(0,0,0,0.35)", "#ffffff");
    if (img) {
      ctx.shadowColor = rgba(s.routeColor, 0.9);
      ctx.shadowBlur = u * 1.2;
      ctx.drawImage(img, -size / 2, -size / 2, size, size);
    }
  } else {
    const r = size * 0.62;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = s.routeColor;
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = u * 0.8;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.lineWidth = u * 0.22;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.stroke();
    const img = vehicleIcon(v.leg.mode, isLight(s.routeColor) ? "#111111" : "#ffffff");
    if (img) ctx.drawImage(img, -size * 0.36, -size * 0.36, size * 0.72, size * 0.72);
  }
  ctx.restore();
}

// ---------------------------------------------------------------- cards

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, u: number, tl: Timeline) {
  const minimal = tl.settings.preset === "minimalist";
  ctx.save();
  roundRect(ctx, x, y, w, h, u * 1.6);
  ctx.fillStyle = minimal ? "rgba(255,255,255,0.9)" : "rgba(8,10,16,0.62)";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = u * 3;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = Math.max(1, u * 0.08);
  ctx.strokeStyle = minimal ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.12)";
  ctx.stroke();
  ctx.restore();
}

function textColors(tl: Timeline) {
  const minimal = tl.settings.preset === "minimalist";
  return {
    main: minimal ? "#111111" : "#ffffff",
    dim: minimal ? "rgba(0,0,0,0.55)" : "rgba(255,255,255,0.62)",
    accent: minimal ? "#111111" : tl.settings.routeColor,
  };
}

function drawStopCard(ctx: CanvasRenderingContext2D, tl: Timeline, stop: PStop, memory: boolean, alpha: number, W: number, H: number, u: number, p = 0) {
  const s = tl.settings;
  const col = textColors(tl);
  const portrait = H > W * 1.1;
  const slide = (1 - easeOutCubic(alpha)) * u * 3;
  const pad = u * 2.6;
  // Cycle through the stop's photos over the dwell; crossfade near each switch.
  const photos = memory ? stop.photos : [];
  const slot = photos.length ? Math.min(photos.length - 1, Math.floor(p * photos.length)) : 0;
  const slotP = photos.length ? p * photos.length - slot : 0;
  const photo = photos.length ? imageIfReady(photos[slot]) ?? photos.map(imageIfReady).find(Boolean) ?? null : null;
  const next = photos.length > 1 && slot < photos.length - 1 && slotP > 0.85 ? imageIfReady(photos[slot + 1]) : null;
  const notes = memory && stop.notes ? stop.notes : "";
  const cw = portrait ? W - u * 8 : Math.min(W * 0.42, u * 62);
  const nameSize = u * (s.font === "serif" ? 5.6 : 5);
  ctx.font = `400 ${u * 1.9}px ${BODY}`;
  const noteLines = notes ? wrapText(ctx, notes, cw - pad * 2, 3) : [];
  const photoH = photo ? cw * 0.56 : 0;
  const ch = pad * 2 + u * 2.2 + nameSize * 1.15 + (s.showDates && stop.date ? u * 3 : 0) + (photoH ? photoH + u * 1.8 : 0) + noteLines.length * u * 2.7 + (stop.kind === "layover" ? u * 0.4 : 0);
  const x = u * 4;
  const y = H - ch - u * (portrait ? 14 : 5) + slide;
  ctx.save();
  ctx.globalAlpha = alpha;
  card(ctx, x, y, cw, ch, u, tl);
  let cy = y + pad;
  if (photo) {
    ctx.save();
    roundRect(ctx, x + pad * 0.6, cy - pad * 0.4, cw - pad * 1.2, photoH, u * 1.1);
    ctx.clip();
    drawCover(ctx, photo, x + pad * 0.6, cy - pad * 0.4, cw - pad * 1.2, photoH, 1.02 + slotP * 0.04);
    if (next) {
      ctx.globalAlpha = alpha * ((slotP - 0.85) / 0.15);
      drawCover(ctx, next, x + pad * 0.6, cy - pad * 0.4, cw - pad * 1.2, photoH, 1.02);
      ctx.globalAlpha = alpha;
    }
    if (photos.length > 1) {
      // Position dots: one per photo.
      const dot = u * 0.45, gap = u * 1.3;
      const dx = x + cw / 2 - ((photos.length - 1) * gap) / 2, dy = cy - pad * 0.4 + photoH - u * 1.3;
      photos.forEach((_, i) => {
        ctx.beginPath();
        ctx.arc(dx + i * gap, dy, dot, 0, Math.PI * 2);
        ctx.fillStyle = i === slot ? "#ffffff" : "rgba(255,255,255,0.45)";
        ctx.fill();
      });
    }
    ctx.restore();
    cy += photoH + u * 1.4;
  }
  ctx.textBaseline = "top";
  ctx.fillStyle = col.accent;
  ctx.font = `600 ${u * 1.55}px ${BODY}`;
  setSpacing(ctx, u * 0.35);
  const kicker = `${s.showFlags && stop.flag ? stop.flag + "  " : ""}${(stop.country || "").toUpperCase()}${stop.kind === "layover" ? "  ·  LAYOVER" : ""}`;
  ctx.fillText(kicker, x + pad, cy);
  setSpacing(ctx, 0);
  cy += u * 2.6;
  ctx.fillStyle = col.main;
  ctx.font = `${s.font === "serif" ? 600 : 700} ${nameSize}px ${headFont(tl)}`;
  let name = stop.name;
  while (ctx.measureText(name).width > cw - pad * 2 && name.length > 4) name = name.slice(0, -2);
  if (name !== stop.name) name += "…";
  ctx.fillText(name, x + pad, cy);
  cy += nameSize * 1.2;
  if (s.showDates && stop.date) {
    ctx.fillStyle = col.dim;
    ctx.font = `500 ${u * 1.8}px ${BODY}`;
    ctx.fillText(formatDate(stop.date) ?? "", x + pad, cy);
    cy += u * 3;
  }
  if (noteLines.length) {
    ctx.fillStyle = col.main;
    ctx.font = `italic 400 ${u * 1.9}px ${s.font === "serif" ? FONT_STACKS.serif : BODY}`;
    for (const line of noteLines) {
      ctx.fillText(line, x + pad, cy);
      cy += u * 2.7;
    }
  }
  ctx.restore();
}

function drawLegChip(ctx: CanvasRenderingContext2D, tl: Timeline, leg: PLeg, p: number, alpha: number, W: number, u: number) {
  const s = tl.settings;
  const col = textColors(tl);
  const tracker = s.preset === "flight-tracker";
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `600 ${u * 1.7}px ${tracker ? FONT_STACKS.mono : BODY}`;
  setSpacing(ctx, u * 0.15);
  const route = `${leg.from.name.toUpperCase()}  →  ${leg.to.name.toUpperCase()}`;
  const info = `${leg.label.toUpperCase()}  ·  ${Math.round(leg.km * p).toLocaleString("en-US")} / ${Math.round(leg.km).toLocaleString("en-US")} KM${leg.source === "illustrative" ? "  ·  APPROX." : ""}`;
  const w = Math.min(W - u * 6, Math.max(ctx.measureText(route).width, ctx.measureText(info).width * 0.9) + u * 6);
  const h = u * 8.4;
  const x = (W - w) / 2;
  const y = u * 3.5;
  card(ctx, x, y, w, h, u, tl);
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = col.main;
  ctx.fillText(route, W / 2, y + u * 1.4, w - u * 2);
  ctx.font = `500 ${u * 1.35}px ${tracker ? FONT_STACKS.mono : BODY}`;
  ctx.fillStyle = col.dim;
  ctx.fillText(info, W / 2, y + u * 3.8, w - u * 2);
  // progress bar
  const bx = x + u * 2.2, bw = w - u * 4.4, by = y + h - u * 1.7;
  ctx.fillStyle = tl.settings.preset === "minimalist" ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.15)";
  roundRect(ctx, bx, by, bw, u * 0.4, u * 0.2);
  ctx.fill();
  ctx.fillStyle = col.accent;
  roundRect(ctx, bx, by, Math.max(u * 0.4, bw * p), u * 0.4, u * 0.2);
  ctx.fill();
  setSpacing(ctx, 0);
  ctx.restore();
}

function drawTitle(ctx: CanvasRenderingContext2D, tl: Timeline, alpha: number, p: number, W: number, H: number, u: number) {
  const s = tl.settings;
  const col = { main: "#ffffff", dim: "rgba(255,255,255,0.75)", accent: s.preset === "minimalist" ? "#ffffff" : s.routeColor };
  const rise = (1 - easeOutCubic(clamp01(p * 3))) * u * 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = u * 2;
  const kicker = tl.mode === "recap" ? "YOUR YEAR IN TRAVEL" : `${tl.stops.length} DESTINATIONS  ·  ${tl.legs.length} LEGS`;
  ctx.font = `600 ${u * 1.7}px ${BODY}`;
  setSpacing(ctx, u * 0.6);
  ctx.fillStyle = col.accent;
  ctx.fillText(kicker, W / 2, H / 2 - u * 9 + rise);
  setSpacing(ctx, 0);
  const title = s.introTitle || tl.title;
  let size = u * (s.font === "serif" ? 9.5 : 8.5);
  ctx.font = `${s.font === "serif" ? 600 : 800} ${size}px ${headFont(tl)}`;
  while (ctx.measureText(title).width > W * 0.88 && size > u * 3) {
    size *= 0.92;
    ctx.font = `${s.font === "serif" ? 600 : 800} ${size}px ${headFont(tl)}`;
  }
  ctx.fillStyle = col.main;
  ctx.fillText(title, W / 2, H / 2 + rise * 0.6);
  const sub = s.introSubtitle || tl.subtitle;
  if (sub) {
    ctx.font = `${s.font === "serif" ? "italic 400" : "400"} ${u * 2.6}px ${s.font === "serif" ? FONT_STACKS.serif : BODY}`;
    ctx.fillStyle = col.dim;
    ctx.fillText(sub, W / 2, H / 2 + size * 0.75 + rise * 0.3);
  }
  ctx.restore();
}

function drawTripCard(ctx: CanvasRenderingContext2D, tl: Timeline, index: number, alpha: number, W: number, H: number, u: number) {
  const trip = tl.trips[index];
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = u * 2;
  ctx.font = `600 ${u * 1.6}px ${BODY}`;
  setSpacing(ctx, u * 0.5);
  ctx.fillStyle = tl.settings.routeColor;
  ctx.fillText(`TRIP ${index + 1} OF ${tl.trips.length}`, W / 2, H * 0.22);
  setSpacing(ctx, 0);
  ctx.font = `${tl.settings.font === "serif" ? 600 : 800} ${u * 6}px ${headFont(tl)}`;
  ctx.fillStyle = "#fff";
  ctx.fillText(trip.title, W / 2, H * 0.22 + u * 6, W * 0.9);
  if (trip.dateLabel) {
    ctx.font = `500 ${u * 2}px ${BODY}`;
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.fillText(trip.dateLabel, W / 2, H * 0.22 + u * 11);
  }
  ctx.restore();
}

function drawStats(ctx: CanvasRenderingContext2D, tl: Timeline, alpha: number, local: number, W: number, H: number, u: number) {
  const st = tl.stats;
  if (!st) return;
  const s = tl.settings;
  const accent = s.preset === "minimalist" ? "#ffffff" : s.routeColor;
  const items: [number, string, string?][] = [
    [st.cities, st.cities === 1 ? "City" : "Cities"],
    [st.countries, st.countries === 1 ? "Country" : "Countries"],
    [st.continents, st.continents === 1 ? "Continent" : "Continents"],
    [Math.round(st.distanceKm), "km traveled"],
    [st.flights, st.flights === 1 ? "Flight" : "Flights"],
    tl.mode === "recap"
      ? [st.internationalTrips, st.internationalTrips === 1 ? "International trip" : "International trips"]
      : [st.travelDays ?? tl.legs.length, st.travelDays != null ? "Days on the road" : "Legs"],
  ];
  const portrait = H > W * 1.1;
  const cols = portrait ? 2 : 3;
  const rows = Math.ceil(items.length / cols);
  const cellW = Math.min(W * 0.86, u * 150) / cols;
  const cellH = u * (portrait ? 17 : 15);
  const gridW = cellW * cols;
  const top = H / 2 - (rows * cellH) / 2 + u * 5;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = u * 1.5;
  ctx.font = `600 ${u * 1.7}px ${BODY}`;
  setSpacing(ctx, u * 0.6);
  ctx.fillStyle = accent;
  const heading = tl.mode === "recap" ? tl.title.toUpperCase() : "JOURNEY IN NUMBERS";
  ctx.fillText(heading, W / 2, top - u * 6);
  setSpacing(ctx, 0);
  items.forEach(([value, label], i) => {
    const cx = W / 2 - gridW / 2 + cellW * (i % cols) + cellW / 2;
    const cy = top + cellH * Math.floor(i / cols) + cellH * 0.55;
    const start = 300 + i * 160;
    const k = easeOutCubic(clamp01((local - start) / 1500));
    const shown = Math.round(value * k);
    const appear = clamp01((local - start) / 400);
    ctx.globalAlpha = alpha * appear;
    ctx.font = `${s.font === "serif" ? 600 : 800} ${u * (portrait ? 7.5 : 8)}px ${headFont(tl)}`;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(shown.toLocaleString("en-US"), cx, cy + (1 - appear) * u * 2);
    ctx.font = `500 ${u * 1.8}px ${BODY}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(label, cx, cy + u * 3.6);
  });
  ctx.restore();
}

function drawMontage(ctx: CanvasRenderingContext2D, photos: string[], local: number, per: number, alpha: number, W: number, H: number, u: number) {
  const idx = Math.min(photos.length - 1, Math.floor(local / per));
  ctx.save();
  ctx.globalAlpha = alpha;
  for (let k = Math.max(0, idx - 2); k <= idx; k++) {
    const img = imageIfReady(photos[k]);
    if (!img) continue;
    const lp = clamp01((local - k * per) / per);
    const w = Math.min(W, H) * 0.62;
    const h = w * 0.75;
    const rot = ((k % 3) - 1) * 0.06;
    const enter = easeOutCubic(clamp01(lp * 2.5));
    ctx.save();
    ctx.translate(W / 2 + ((k % 2) * 2 - 1) * u * 2, H / 2 + (1 - enter) * H * 0.4);
    ctx.rotate(rot * enter);
    ctx.fillStyle = "#fff";
    ctx.shadowColor = "rgba(0,0,0,0.5)";
    ctx.shadowBlur = u * 3;
    ctx.fillRect(-w / 2 - u, -h / 2 - u, w + u * 2, h + u * 5);
    ctx.shadowBlur = 0;
    ctx.beginPath();
    ctx.rect(-w / 2, -h / 2, w, h);
    ctx.clip();
    drawCover(ctx, img, -w / 2, -h / 2, w, h, 1 + lp * 0.06);
    ctx.restore();
  }
  ctx.restore();
}

function drawOutro(ctx: CanvasRenderingContext2D, tl: Timeline, alpha: number, p: number, W: number, H: number, u: number) {
  const s = tl.settings;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.shadowColor = "rgba(0,0,0,0.6)";
  ctx.shadowBlur = u * 2;
  const scale = 1 + p * 0.04;
  ctx.translate(W / 2, H / 2);
  ctx.scale(scale, scale);
  let size = u * 7;
  ctx.font = `${s.font === "serif" ? "italic 600" : "800"} ${size}px ${headFont(tl)}`;
  while (ctx.measureText(tl.outroText).width > W * 0.86 && size > u * 3) {
    size *= 0.92;
    ctx.font = `${s.font === "serif" ? "italic 600" : "800"} ${size}px ${headFont(tl)}`;
  }
  ctx.fillStyle = "#fff";
  ctx.fillText(tl.outroText, 0, 0);
  if (tl.outroSub) {
    ctx.font = `500 ${u * 2}px ${BODY}`;
    ctx.fillStyle = "rgba(255,255,255,0.7)";
    ctx.fillText(tl.outroSub, 0, size * 0.9);
  }
  ctx.restore();
}

function drawHud(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, W: number, H: number, u: number) {
  if (frame.hud.alpha <= 0) return;
  const s = tl.settings;
  const tracker = s.preset === "flight-tracker";
  ctx.save();
  ctx.globalAlpha = frame.hud.alpha * 0.95;
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.font = `600 ${u * 1.5}px ${tracker ? FONT_STACKS.mono : BODY}`;
  setSpacing(ctx, u * 0.2);
  const txt = `${Math.round(frame.hud.km).toLocaleString("en-US")} KM   ·   ${frame.hud.cities} ${frame.hud.cities === 1 ? "CITY" : "CITIES"}   ·   ${frame.hud.countries} ${frame.hud.countries === 1 ? "COUNTRY" : "COUNTRIES"}`;
  ctx.shadowColor = "rgba(0,0,0,0.8)";
  ctx.shadowBlur = u;
  ctx.fillStyle = s.preset === "minimalist" ? "#111" : "rgba(255,255,255,0.9)";
  ctx.fillText(txt, W - u * 4, H - u * 3.5);
  ctx.restore();
}

// ---------------------------------------------------------------- entry point

export function renderFrame(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, proj: Projector) {
  const W = proj.width, H = proj.height;
  const u = Math.min(W, H) / 100;
  ctx.clearRect(0, 0, W, H);
  drawRoutes(ctx, tl, frame, proj, u);
  drawMarkers(ctx, tl, frame, proj, u);
  drawVehicle(ctx, tl, frame, proj, u);

  if (frame.dim > 0) {
    ctx.fillStyle = `rgba(4,6,12,${frame.dim})`;
    ctx.fillRect(0, 0, W, H);
  }
  // Cinematic vignette.
  if (tl.settings.preset === "cinematic" || tl.settings.preset === "documentary") {
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.6);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(1, "rgba(0,0,0,0.45)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  for (const o of frame.overlays) {
    switch (o.type) {
      case "title": drawTitle(ctx, tl, o.alpha, o.p, W, H, u); break;
      case "stop": drawStopCard(ctx, tl, o.stop, o.memory, o.alpha, W, H, u, o.p); break;
      case "leg": drawLegChip(ctx, tl, o.leg, o.p, o.alpha, W, u); break;
      case "trip": drawTripCard(ctx, tl, o.index, o.alpha, W, H, u); break;
      case "stats": drawStats(ctx, tl, o.alpha, o.local, W, H, u); break;
      case "montage": drawMontage(ctx, o.photos, o.local, o.per, o.alpha, W, H, u); break;
      case "outro": drawOutro(ctx, tl, o.alpha, o.p, W, H, u); break;
    }
  }
  drawHud(ctx, tl, frame, W, H, u);
}

/** Static frame drawing for the editor: routes + markers only. */
export function renderStatic(ctx: CanvasRenderingContext2D, tl: Timeline, frame: Frame, proj: Projector) {
  const u = Math.min(proj.width, proj.height) / 100;
  ctx.clearRect(0, 0, proj.width, proj.height);
  drawRoutes(ctx, tl, frame, proj, u);
  drawMarkers(ctx, tl, frame, proj, u);
}
