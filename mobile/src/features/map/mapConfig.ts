import { depthCovers, type DepthData } from "../../core/depth";
import type { Spot } from "../../lib/local";

/** Free vector base map (OpenFreeMap, OpenStreetMap data). No key. */
export const BASE_STYLE = "https://tiles.openfreemap.org/styles/liberty";

/** OpenSeaMap sea marks overlay: buoys, beacons, lights, harbour marks. */
export const SEAMARK_TILES = ["https://tiles.openseamap.org/seamark/{z}/{x}/{y}.png"];

export const ATTRIBUTION = "© OpenStreetMap · OpenFreeMap · OpenSeaMap · GEBCO";

export const GULF_START = { center: [50.55, 26.1] as [number, number], zoom: 9.2 };

export type SpotMapProps = {
  spots: Spot[];
  selectedId?: string;
  pending?: { lat: number; lng: number } | null;
  seamarks: boolean;
  depth: boolean;
  /** Satellite imagery tiles, drawn under every other layer of ours. */
  satellite?: { tiles: string[]; tileSize: number; maxzoom: number } | null;
  /** World sea-floor relief under the depth bands (outside the Gulf). */
  ocean?: { tiles: string[]; tileSize: number; maxzoom: number } | null;
  /** GEBCO depth bands and contour lines for the view (bundled Gulf or a world pack), once loaded. */
  depthData?: DepthData | null;
  /** Called when the map stops moving. */
  onView?: (v: MapView) => void;
  focus?: { lat: number; lng: number; key: string; zoom?: number } | null;
  /** Where the map opens (the chosen country). */
  home?: { lat: number; lng: number; zoom: number };
  /** Live position of the angler, drawn as a blue dot. */
  me?: { lat: number; lng: number } | null;
  /** While guiding to a spot: a dashed line from the angler to it, and the camera follows the angler. */
  route?: { from: { lat: number; lng: number }; to: { lat: number; lng: number } } | null;
  follow?: boolean;
  /** Fit both points on screen once (start of guidance). */
  fit?: { a: { lat: number; lng: number }; b: { lat: number; lng: number }; key: string } | null;
  /** Drive mode: camera close behind the angler, tilted, turned so "ahead" is up. */
  drive?: { bearing: number } | null;
  /** Direction of travel in degrees, for the arrow on the angler's dot. */
  heading?: number | null;
  /** Planned legs: car legs dashed grey, sea legs solid. */
  legs?: { from: { lat: number; lng: number }; to: { lat: number; lng: number }; mode: "car" | "sea" }[];
  /** The way actually travelled, drawn dotted. */
  track?: { lat: number; lng: number }[];
  /** Anchor swing circle; red when the boat has dragged outside it. */
  ring?: { center: { lat: number; lng: number }; radiusM: number; alarm: boolean } | null;
  /** Start, launch point and man-overboard marks. */
  marks?: { lat: number; lng: number; kind: "start" | "launch" | "mob" | "anchor" }[];
  /** Sea-floor relief images laid over the depth colours (from reliefFor). */
  relief?: { id: string; url: string; coordinates: [[number, number], [number, number], [number, number], [number, number]] }[] | null;
  /** Wrecks, obstructions and rocks (OpenStreetMap), as from hazardsGeoJSON. */
  hazards?: GeoJSON.FeatureCollection | null;
  onPressHazard?: (i: number) => void;
  /** Marinas, marine fuel, slipways and harbours (OpenStreetMap), as from harboursGeoJSON. */
  harbours?: GeoJSON.FeatureCollection | null;
  onPressHarbour?: (i: number) => void;
  onPressMap: (p: { lat: number; lng: number }) => void;
  onPressSpot: (id: string) => void;
};

export function spotsGeoJSON(spots: Spot[], selectedId?: string): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: spots.map((s) => ({
      type: "Feature",
      id: s.id,
      properties: { id: s.id, name: s.name, kind: s.kind, selected: s.id === selectedId ? 1 : 0 },
      geometry: { type: "Point", coordinates: [s.lng, s.lat] },
    })),
  };
}

export function pendingGeoJSON(p: SpotMapProps["pending"]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: p ? [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [p.lng, p.lat] } }] : [],
  };
}

/** Saved spots as pins: teal with a fish from the shore, gold with a boat, navy with an anchor offshore. */
export const PIN_IMAGES = {
  "pin-shore": require("../../../assets/map/pin-shore.png"),
  "pin-boat": require("../../../assets/map/pin-boat.png"),
  "pin-offshore": require("../../../assets/map/pin-offshore.png"),
} as const;
export const SPOT_PIN_LAYOUT = {
  "icon-image": ["match", ["get", "kind"], "boat", "pin-boat", "offshore", "pin-offshore", "pin-shore"],
  "icon-size": ["case", ["==", ["get", "selected"], 1], 0.52, 0.4],
  "icon-anchor": "bottom",
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  "symbol-sort-key": ["get", "selected"],
} as const;
export const SPOT_LABEL_LAYOUT = { "text-field": ["get", "name"], "text-size": 12, "text-offset": [0, 0.4], "text-anchor": "top" } as const;

// Same paint on native and web.
export const SPOT_CIRCLE_PAINT = {
  "circle-radius": ["case", ["==", ["get", "selected"], 1], 10, 7],
  "circle-color": ["case", ["==", ["get", "selected"], 1], "#f1c40f", "#2bb3c0"],
  "circle-stroke-width": 2,
  "circle-stroke-color": "#ffffff",
} as const;

/** The relief is made from a ~1 km grid: strong when zoomed out, gone by the zoom where it would only blur. */
export const RELIEF_PAINT = {
  "raster-opacity": ["interpolate", ["linear"], ["zoom"], 6, 1, 9, 0.9, 10.5, 0.45, 11.5, 0],
  "raster-resampling": "linear",
  "raster-fade-duration": 0,
} as const;

/** Wreck charcoal, obstruction purple, rock brown; a red ring when it is a danger to boats. */
export const HAZARD_CIRCLE_PAINT = {
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 3, 12, 6],
  "circle-color": ["match", ["get", "kind"], "w", "#343a40", "o", "#862e9c", "#8b5a2b"],
  "circle-stroke-width": ["case", ["==", ["get", "danger"], 1], 2.5, 1.2],
  "circle-stroke-color": ["case", ["==", ["get", "danger"], 1], "#e03131", "#ffffff"],
} as const;
export const HAZARD_LABEL_LAYOUT = {
  "text-field": ["step", ["zoom"], "", 11, ["get", "label"]],
  "text-size": 10,
  "text-offset": [0, 1],
  "text-anchor": "top",
  "text-optional": true,
} as const;

/** Fuel orange, marina blue, slipway green, harbour slate. */
export const HARBOUR_CIRCLE_PAINT = {
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 7, 3.5, 12, 7],
  "circle-color": ["match", ["get", "kind"], "f", "#f08c00", "m", "#1e5aa8", "s", "#2f9e44", "#5c7c99"],
  "circle-stroke-width": ["case", ["==", ["get", "fuel"], 1], 2.5, 1.5],
  "circle-stroke-color": ["case", ["==", ["get", "fuel"], 1], "#ffd43b", "#ffffff"],
} as const;
/** Names only when zoomed in, so the coast does not fill with text. */
export const HARBOUR_LABEL_LAYOUT = {
  "text-field": ["step", ["zoom"], "", 11, ["get", "name"]],
  "text-size": 11,
  "text-offset": [0, 1.1],
  "text-anchor": "top",
  "text-optional": true,
} as const;
export const HARBOUR_LABEL_PAINT = { "text-color": "#0b2b45", "text-halo-color": "#ffffff", "text-halo-width": 1.4 } as const;

export const PENDING_CIRCLE_PAINT = {
  "circle-radius": 9,
  "circle-color": "#ffffff",
  "circle-stroke-width": 3,
  "circle-stroke-color": "#2bb3c0",
} as const;

export function meGeoJSON(me: SpotMapProps["me"], heading?: number | null): GeoJSON.FeatureCollection {
  if (!me) return { type: "FeatureCollection", features: [] };
  const f: GeoJSON.Feature[] = [{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [me.lng, me.lat] } }];
  if (heading != null) {
    // A small arrow ahead of the dot, pointing the way the angler is moving (about 60 m long).
    const k = Math.cos((me.lat * Math.PI) / 180);
    const at = (deg: number, m: number): [number, number] => {
      const a = ((heading + deg) * Math.PI) / 180;
      return [me.lng + (Math.sin(a) * m) / (111320 * k), me.lat + (Math.cos(a) * m) / 110540];
    };
    f.push({ type: "Feature", properties: { arrow: 1 }, geometry: { type: "Polygon", coordinates: [[at(0, 70), at(140, 26), at(180, 12), at(-140, 26), at(0, 70)]] } });
  }
  return { type: "FeatureCollection", features: f };
}

export const ARROW_FILTER = ["==", ["get", "arrow"], 1] as const;
export const DOT_FILTER = ["!=", ["get", "arrow"], 1] as const;
export const ARROW_PAINT = { "fill-color": "#3b82f6", "fill-opacity": 0.9 } as const;
/** Camera in drive mode: the angler sits low on the screen so more of what is ahead shows. */
export const DRIVE = { zoom: 15.2, pitch: 52, padding: { top: 260, bottom: 40, left: 0, right: 0 } };

export function routeGeoJSON(r: SpotMapProps["route"]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: r
      ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: [[r.from.lng, r.from.lat], [r.to.lng, r.to.lat]] } }]
      : [],
  };
}

export const ME_CIRCLE_PAINT = {
  "circle-radius": 8,
  "circle-color": "#3b82f6",
  "circle-stroke-width": 3,
  "circle-stroke-color": "#ffffff",
} as const;

export const ROUTE_LINE_PAINT = {
  "line-color": "#f1c40f",
  "line-width": 3,
  "line-dasharray": [2, 2],
} as const;

export const fitBox = (f: NonNullable<SpotMapProps["fit"]>): [number, number, number, number] => [
  Math.min(f.a.lng, f.b.lng), Math.min(f.a.lat, f.b.lat), Math.max(f.a.lng, f.b.lng), Math.max(f.a.lat, f.b.lat),
];
// Room for the pills on top and the guidance sheet at the bottom.
export const FIT_PADDING = { top: 220, right: 40, bottom: 300, left: 40 };

export function legsGeoJSON(legs: SpotMapProps["legs"]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (legs ?? []).map((l) => ({
      type: "Feature",
      properties: { mode: l.mode },
      geometry: { type: "LineString", coordinates: [[l.from.lng, l.from.lat], [l.to.lng, l.to.lat]] },
    })),
  };
}

export function marksGeoJSON(marks: SpotMapProps["marks"]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: (marks ?? []).map((m) => ({ type: "Feature", properties: { kind: m.kind }, geometry: { type: "Point", coordinates: [m.lng, m.lat] } })),
  };
}

export const CAR_FILTER = ["==", ["get", "mode"], "car"] as const;
export const SEA_FILTER = ["==", ["get", "mode"], "sea"] as const;
export const CAR_LINE_PAINT = { "line-color": "#8aa4b8", "line-width": 3, "line-dasharray": [1, 1.5] } as const;
export const SEA_LINE_PAINT = { "line-color": "#2bb3c0", "line-width": 4 } as const;
export const MARK_CIRCLE_PAINT = {
  "circle-radius": 8,
  "circle-color": ["match", ["get", "kind"], "start", "#ffffff", "launch", "#f39c12", "mob", "#e74c3c", "anchor", "#d9b36c", "#ffffff"],
  "circle-stroke-width": 3,
  "circle-stroke-color": ["match", ["get", "kind"], "start", "#3b82f6", "#ffffff"],
} as const;

/** Map view as the map reports it after a move: centre, zoom and [west, south, east, north]. */
export type MapView = { lng: number; lat: number; zoom: number; bounds: [number, number, number, number] | null };
/** The Esri sea-floor relief stays off where our GEBCO bands draw the sea: it paints land in its
 * own flat colour and would hide islands and coast under it. */
export const esriOff = (d: DepthData | null | undefined, lng: number, lat: number, zoom: number) => zoom >= 6 && depthCovers(d, lng, lat);

/** Base-map layer that holds sea, lakes and lagoons (OpenMapTiles "water"). */
export const WATER_LAYER = "water";

/** What the map component can answer for the screen. */
export type SpotMapHandle = {
  /** For each point: is it water on the base map? null when it is off screen or not drawn yet. */
  waterAt: (pts: { lat: number; lng: number }[]) => Promise<(boolean | null)[]>;
  /** The visible area as [west, south, east, north]. */
  bounds: () => Promise<[number, number, number, number] | null>;
};

const DC = ["-1", "#e2cf9c", "0", "#cfeff0", "1", "#a9e1e6", "2", "#7fcbd6", "3", "#55afc4", "4", "#3790ae", "5", "#237396", "6", "#165a7e", "7", "#0d4466"];
export const DEPTH_FILL_PAINT = {
  "fill-color": ["match", ["to-string", ["get", "b"]], ...DC, "#0d4466"],
  "fill-opacity": 0.85,
  "fill-antialias": true,
} as const;
export const CONTOUR_PAINT = { "line-color": "#0f4c5c", "line-width": 0.8, "line-opacity": 0.55 } as const;
export const CONTOUR_LABEL_LAYOUT = {
  "symbol-placement": "line",
  "text-field": ["get", "label"],
  "text-font": ["Noto Sans Regular"],
  "text-size": 10,
} as const;
export const CONTOUR_LABEL_PAINT = { "text-color": "#0f4c5c", "text-halo-color": "#ffffff", "text-halo-width": 1.2 } as const;
export const EMPTY_FC: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

export function trackGeoJSON(t: SpotMapProps["track"]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: t && t.length > 1 ? [{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: t.map((p) => [p.lng, p.lat]) } }] : [],
  };
}
export const TRACK_PAINT = { "line-color": "#ffffff", "line-width": 2.5, "line-opacity": 0.85, "line-dasharray": [0.5, 1.6] } as const;

export function ringGeoJSON(r: SpotMapProps["ring"], ringFn: (c: { lat: number; lng: number }, m: number) => [number, number][]): GeoJSON.FeatureCollection {
  return {
    type: "FeatureCollection",
    features: r ? [{ type: "Feature", properties: { alarm: r.alarm ? 1 : 0 }, geometry: { type: "Polygon", coordinates: [ringFn(r.center, r.radiusM)] } }] : [],
  };
}
export const RING_FILL_PAINT = { "fill-color": ["case", ["==", ["get", "alarm"], 1], "#e5675a", "#d9b36c"], "fill-opacity": 0.14 } as const;
export const RING_LINE_PAINT = { "line-color": ["case", ["==", ["get", "alarm"], 1], "#e5675a", "#d9b36c"], "line-width": 2 } as const;
