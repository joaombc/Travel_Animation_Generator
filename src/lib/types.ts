export type LngLat = [number, number];

export const TRANSPORT_MODES = ["plane", "ship", "car", "bus", "train", "bike", "walk", "custom"] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export interface Place {
  name: string;
  /** Country display name (English). */
  country: string;
  /** ISO 3166-1 alpha-2, upper-case. Empty if unknown. */
  countryCode: string;
  lat: number;
  lng: number;
  kind?: "city" | "airport" | "country" | "place";
  region?: string;
}

export type StopKind = "stay" | "layover";

export interface Stop {
  id: string;
  place: Place;
  arrival?: string; // ISO date yyyy-mm-dd
  departure?: string;
  kind: StopKind;
  /** Layovers only count as visited when this is true. */
  countAsVisited?: boolean;
  notes?: string;
  photos: string[];
  /** Whether the photo/notes appear in the animation and exported video. */
  showMemory?: boolean;
}

/**
 * Where a route geometry came from. "road" is real routing data from OSRM;
 * "great-circle" is geodesically correct for flights; "illustrative" is an
 * approximation (ship, train, or a road route that could not be fetched).
 */
export type RouteSource = "great-circle" | "road" | "illustrative";

export interface RouteGeometry {
  coords: LngLat[];
  source: RouteSource;
  distanceKm: number;
  provider?: string;
}

export interface Leg {
  id: string;
  fromId: string;
  toId: string;
  mode: TransportMode;
  customLabel?: string;
  route?: RouteGeometry;
  /** Seconds this leg's travel animation lasts at 1× speed. Unset: the journey's setting for its mode. */
  durationSec?: number;
}

export type MapStyleId = "night" | "globe" | "satellite" | "flat" | "dark";
export type PresetId = "cinematic" | "minimalist" | "documentary" | "flight-tracker";
export type MarkerStyle = "dot" | "ring" | "pin" | "glow";
export type FontId = "sans" | "serif" | "mono";
export type CameraStyle = "dynamic" | "smooth" | "static";

export interface MusicSettings {
  kind: "none" | "ambient" | "upload";
  url?: string;
  name?: string;
  volume: number;
}

export interface AnimationSettings {
  preset: PresetId;
  mapStyle: MapStyleId;
  routeColor: string;
  accentColor: string;
  markerStyle: MarkerStyle;
  font: FontId;
  camera: CameraStyle;
  /** Max camera pitch in degrees during travel. */
  pitch: number;
  /** Playback speed multiplier: >1 is faster (shorter video). */
  speed: number;
  /** Seconds each kind of trip takes at 1× speed. A mode left out is timed by its distance. */
  travelTime: Partial<Record<TransportMode, number>>;
  /** Seconds the camera stays at a stop at 1× speed. Unset: the built-in pacing. Layovers get 40% of it. */
  stopTime?: number;
  routeWidth: number;
  showLabels: boolean;
  showFlags: boolean;
  showDates: boolean;
  showMemories: boolean;
  showIcons: boolean;
  showRoutes: boolean;
  showStats: boolean;
  intro: boolean;
  outro: boolean;
  introTitle?: string;
  introSubtitle?: string;
  music: MusicSettings;
}

export interface Journey {
  id: string;
  title: string;
  year: number;
  stops: Stop[];
  legs: Leg[];
  settings: AnimationSettings;
  shareId?: string | null;
  isPublic?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SavedPreset {
  id: string;
  name: string;
  settings: AnimationSettings;
}

/** Photos one destination can hold. */
export const MAX_STOP_PHOTOS = 40;

export interface UserInfo {
  id: string;
  email: string | null;
  name: string | null;
  isGuest: boolean;
}
