import type { LngLat, RouteGeometry, TransportMode } from "./types.ts";
import { bowedArc, greatCircle, haversineKm } from "./geo/sphere.ts";

export interface TransportMeta {
  label: string;
  /** Lucide icon name used for both UI and the map vehicle sprite. */
  icon: string;
  /** Whether the vehicle sprite rotates to follow the heading. */
  rotates: boolean;
  /** Icon's own heading in its artwork, degrees clockwise from north. */
  iconHeading: number;
  /** Road profile on the routing service, if any. */
  roadProfile?: "car" | "bike" | "foot";
  /** Longest leg (km) we will ask the router for. */
  maxRoadKm?: number;
  /** Line dash pattern in multiples of the line width; empty = solid. */
  dash: number[];
  /** Relative pace: higher = this mode is shown moving more slowly. */
  pace: number;
}

export const TRANSPORT: Record<TransportMode, TransportMeta> = {
  plane: { label: "Airplane", icon: "plane", rotates: true, iconHeading: 45, dash: [], pace: 1 },
  ship: { label: "Ship / Ferry", icon: "ship", rotates: false, iconHeading: 0, dash: [1.5, 2.5], pace: 1.25 },
  car: { label: "Car", icon: "car", rotates: false, iconHeading: 0, roadProfile: "car", maxRoadKm: 4000, dash: [], pace: 1.15 },
  bus: { label: "Bus", icon: "bus", rotates: false, iconHeading: 0, roadProfile: "car", maxRoadKm: 4000, dash: [], pace: 1.2 },
  train: { label: "Train", icon: "train-front", rotates: false, iconHeading: 0, dash: [4, 1.5], pace: 1.1 },
  bike: { label: "Bicycle", icon: "bike", rotates: false, iconHeading: 0, roadProfile: "bike", maxRoadKm: 600, dash: [], pace: 1.35 },
  walk: { label: "Walking", icon: "footprints", rotates: false, iconHeading: 0, roadProfile: "foot", maxRoadKm: 120, dash: [0.5, 2], pace: 1.45 },
  custom: { label: "Custom", icon: "sparkles", rotates: false, iconHeading: 0, dash: [2, 2], pace: 1.1 },
};

export function suggestMode(a: LngLat, b: LngLat): TransportMode {
  const km = haversineKm(a, b);
  return km > 600 ? "plane" : "car";
}

/**
 * Route geometry that needs no network: great circle for flights, an
 * illustrative arc for everything else. Road modes start from this and are
 * upgraded to real routing data when the router answers.
 */
export function localRoute(mode: TransportMode, a: LngLat, b: LngLat): RouteGeometry {
  const km = haversineKm(a, b);
  if (mode === "plane") {
    return { coords: greatCircle(a, b), source: "great-circle", distanceKm: km };
  }
  if (mode === "ship") {
    return { coords: bowedArc(a, b, 0.1), source: "illustrative", distanceKm: km * 1.12, provider: "maritime approximation" };
  }
  if (mode === "train") {
    return { coords: bowedArc(a, b, 0.05), source: "illustrative", distanceKm: km * 1.15, provider: "rail approximation" };
  }
  return {
    coords: bowedArc(a, b, 0.03),
    source: "illustrative",
    distanceKm: km * (mode === "custom" ? 1 : 1.25),
    provider: "estimated",
  };
}

export function wantsRoadRoute(mode: TransportMode, a: LngLat, b: LngLat): boolean {
  const meta = TRANSPORT[mode];
  if (!meta.roadProfile) return false;
  return haversineKm(a, b) <= (meta.maxRoadKm ?? 0);
}

export const ROUTE_SOURCE_LABEL: Record<RouteGeometry["source"], string> = {
  "great-circle": "Great-circle path",
  road: "Real road route",
  illustrative: "Illustrative route",
};
