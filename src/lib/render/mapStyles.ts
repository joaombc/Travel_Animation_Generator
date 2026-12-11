import type { StyleSpecification } from "maplibre-gl";
import type { MapStyleId } from "../types.ts";

export interface MapStyleDef {
  id: MapStyleId;
  name: string;
  globe: boolean;
  /** Space/background colours used behind the globe (also drawn in exports). */
  space: [string, string];
  style: StyleSpecification;
}

const GIBS = (layer: string, ext: string, date = "") =>
  [`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/${layer}/default/${date ? date + "/" : ""}GoogleMapsCompatible_Level8/{z}/{y}/{x}.${ext}`];
const ESRI = (service: string) => [`https://server.arcgisonline.com/ArcGIS/rest/services/${service}/MapServer/tile/{z}/{y}/{x}`];

const NASA_ATTR = 'Imagery: <a href="https://earthdata.nasa.gov/gibs">NASA EOSDIS GIBS</a>';
const ESRI_CANVAS_ATTR = "Esri, HERE, Garmin, © OpenStreetMap contributors, and the GIS user community";
const ESRI_ATTR = "Imagery © Esri, Maxar, Earthstar Geographics, and the GIS User Community";

function rasterStyle(tiles: string[], attribution: string, paint: Record<string, unknown>, sky: Record<string, unknown>, maxzoom = 18): StyleSpecification {
  return {
    version: 8,
    sources: {
      base: { type: "raster", tiles, tileSize: 256, attribution, maxzoom },
    },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": "#0a0d14" } },
      { id: "base", type: "raster", source: "base", paint: { "raster-fade-duration": 0, ...paint } },
    ],
    sky: sky as StyleSpecification["sky"],
  };
}

const SPACE_SKY = {
  "sky-color": "#04060c",
  "horizon-color": "#2b4a7a",
  "fog-color": "#0a1222",
  "sky-horizon-blend": 0.6,
  "horizon-fog-blend": 0.5,
  "fog-ground-blend": 0.9,
  "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 8, 0],
};

/** All basemaps are keyless raster sources, so no credentials ever reach the browser. */
export const MAP_STYLES: Record<MapStyleId, MapStyleDef> = {
  night: {
    id: "night",
    name: "Night Earth",
    globe: true,
    space: ["#0b1630", "#02030a"],
    style: rasterStyle(GIBS("VIIRS_Black_Marble", "png", "2016-01-01"), NASA_ATTR, { "raster-contrast": 0.1 }, SPACE_SKY, 8),
  },
  globe: {
    id: "globe",
    name: "Blue Marble",
    globe: true,
    space: ["#0b1630", "#02030a"],
    style: rasterStyle(GIBS("BlueMarble_ShadedRelief_Bathymetry", "jpeg"), NASA_ATTR, { "raster-saturation": -0.1 }, SPACE_SKY, 8),
  },
  satellite: {
    id: "satellite",
    name: "Satellite",
    globe: true,
    space: ["#0b1630", "#02030a"],
    style: rasterStyle(ESRI("World_Imagery"), ESRI_ATTR, { "raster-contrast": 0.05 }, SPACE_SKY, 19),
  },
  flat: {
    id: "flat",
    name: "Flat 2D",
    globe: false,
    space: ["#e9e6df", "#d9d5cc"],
    style: rasterStyle(ESRI("Canvas/World_Light_Gray_Base"), ESRI_CANVAS_ATTR, {}, {}, 16),
  },
  dark: {
    id: "dark",
    name: "Minimal Dark",
    globe: false,
    space: ["#090b10", "#05060a"],
    style: rasterStyle(ESRI("Canvas/World_Dark_Gray_Base"), ESRI_CANVAS_ATTR, { "raster-brightness-max": 0.85 }, {}, 16),
  },
};
