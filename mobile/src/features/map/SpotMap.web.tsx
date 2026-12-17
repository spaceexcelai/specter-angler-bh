import { circle } from "../../core/track";
import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { View } from "react-native";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MLMap, MapMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  ATTRIBUTION, BASE_STYLE, GULF_START, DEPTH_FILL_PAINT, CONTOUR_PAINT, CONTOUR_LABEL_LAYOUT, CONTOUR_LABEL_PAINT, EMPTY_FC, ME_CIRCLE_PAINT, PENDING_CIRCLE_PAINT, ROUTE_LINE_PAINT, SEAMARK_TILES, PIN_IMAGES, SPOT_PIN_LAYOUT, SPOT_LABEL_LAYOUT,
  FIT_PADDING, fitBox, meGeoJSON, pendingGeoJSON, routeGeoJSON, spotsGeoJSON, type SpotMapProps, HARBOUR_CIRCLE_PAINT, HARBOUR_LABEL_LAYOUT, HARBOUR_LABEL_PAINT, RELIEF_PAINT, HAZARD_CIRCLE_PAINT, HAZARD_LABEL_LAYOUT,
  CAR_FILTER, SEA_FILTER, TRACK_PAINT, RING_FILL_PAINT, RING_LINE_PAINT, trackGeoJSON, ringGeoJSON, ARROW_FILTER, DOT_FILTER, ARROW_PAINT, DRIVE, CAR_LINE_PAINT, SEA_LINE_PAINT, MARK_CIRCLE_PAINT, WATER_LAYER, esriOff, legsGeoJSON, marksGeoJSON, type SpotMapHandle,
} from "./mapConfig";

// Arabic labels need the RTL text plugin in maplibre-gl JS (native SDKs shape Arabic themselves).
// The map worker is copied to public/ on install (Metro does not bundle web workers).
let rtlRequested = false;
function ensureRtl() {
  if (rtlRequested) return;
  rtlRequested = true;
  maplibregl.setWorkerUrl("/maplibre-gl-worker.mjs");
  try {
    maplibregl.setRTLTextPlugin("https://unpkg.com/@mapbox/mapbox-gl-rtl-text@0.3.0/dist/mapbox-gl-rtl-text.js", true);
  } catch {
    /* already set */
  }
}

// Seabed shading goes just above the base map's water, so roads, towns and names stay drawn on top of it.
const oceanOn = { current: false };
const shownDepth: { current: SpotMapProps["depthData"] } = { current: null };
// Esri sea-floor tiles only outside the Gulf box; inside it our own bands show the depth.
function oceanVis(m: MLMap) {
  if (!m.getLayer("ocean-layer")) return;
  const c = m.getCenter();
  const show = oceanOn.current && !esriOff(shownDepth.current, c.lng, c.lat, m.getZoom());
  m.setLayoutProperty("ocean-layer", "visibility", show ? "visible" : "none");
}

function aboveWater(m: MLMap): string {
  const ids = m.getStyle().layers.map((l) => l.id);
  const i = ids.indexOf(WATER_LAYER);
  return (i >= 0 && ids[i + 1]) || "depth-fill";
}

export default forwardRef<SpotMapHandle, SpotMapProps>(function SpotMap(
  { spots, selectedId, pending, seamarks, depth, depthData, satellite, ocean, focus, home, me, route, follow, fit, legs, marks, drive, heading, track, ring, relief, hazards, onPressHazard, harbours, onPressHarbour, onPressMap, onPressSpot, onView },
  ref,
) {
  const host = useRef<HTMLDivElement | null>(null);
  const map = useRef<MLMap | null>(null);
  useImperativeHandle(ref, () => ({
    bounds: async () => {
      const b = map.current?.getBounds();
      return b ? [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] : null;
    },
    waterAt: async (pts) => {
      const m = map.current;
      if (!m || !ready.current || !m.getLayer(WATER_LAYER)) return pts.map(() => null);
      const { clientWidth: w, clientHeight: h } = m.getContainer();
      return pts.map((p) => {
        const px = m.project([p.lng, p.lat]);
        if (px.x < 0 || px.y < 0 || px.x > w || px.y > h) return null;
        return m.queryRenderedFeatures(px, { layers: [WATER_LAYER] }).length > 0;
      });
    },
  }));
  const ready = useRef(false);
  const sentDepth = useRef<unknown>(null);
  const syncRef = useRef<() => void>(() => {});
  const cb = useRef({ onPressMap, onPressSpot, onPressHarbour, onPressHazard });
  cb.current = { onPressMap, onPressSpot, onPressHarbour, onPressHazard };
  const viewCb = useRef(onView);
  viewCb.current = onView;

  useEffect(() => {
    if (!host.current) return;
    ensureRtl();
    const m = new maplibregl.Map({
      container: host.current,
      style: BASE_STYLE,
      center: home ? [home.lng, home.lat] : GULF_START.center,
      zoom: home?.zoom ?? GULF_START.zoom,
      attributionControl: false,
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: true }), "top-left");
    m.addControl(new maplibregl.AttributionControl({ compact: true, customAttribution: ATTRIBUTION }), "top-left");
    m.addControl(new maplibregl.ScaleControl({}), "top-left");
    m.on("load", () => {
      m.addSource("depth-bands", { type: "geojson", data: EMPTY_FC, tolerance: 0.6 });
      m.addLayer({ id: "depth-fill", type: "fill", source: "depth-bands", paint: DEPTH_FILL_PAINT as never, layout: { visibility: "none" } });
      m.addSource("depth-lines", { type: "geojson", data: EMPTY_FC });
      m.addLayer({ id: "depth-line", type: "line", source: "depth-lines", paint: CONTOUR_PAINT as never, layout: { visibility: "none" } });
      m.addLayer({ id: "depth-label", type: "symbol", source: "depth-lines", minzoom: 10, layout: { ...(CONTOUR_LABEL_LAYOUT as object), visibility: "none" } as never, paint: CONTOUR_LABEL_PAINT as never });
      m.addSource("seamarks", { type: "raster", tiles: SEAMARK_TILES, tileSize: 256, maxzoom: 18 });
      m.addLayer({ id: "seamarks-layer", type: "raster", source: "seamarks" });
      m.addSource("ring", { type: "geojson", data: ringGeoJSON(null, circle) });
      m.addLayer({ id: "ring-fill", type: "fill", source: "ring", paint: RING_FILL_PAINT as never });
      m.addLayer({ id: "ring-line", type: "line", source: "ring", paint: RING_LINE_PAINT as never });
      m.addSource("track", { type: "geojson", data: trackGeoJSON([]) });
      m.addLayer({ id: "track-line", type: "line", source: "track", paint: TRACK_PAINT as never });
      m.addSource("legs", { type: "geojson", data: legsGeoJSON([]) });
      m.addLayer({ id: "legs-car", type: "line", source: "legs", filter: CAR_FILTER as never, paint: CAR_LINE_PAINT as never });
      m.addLayer({ id: "legs-sea", type: "line", source: "legs", filter: SEA_FILTER as never, paint: SEA_LINE_PAINT as never });
      m.addSource("marks", { type: "geojson", data: marksGeoJSON([]) });
      m.addLayer({ id: "marks-circle", type: "circle", source: "marks", paint: MARK_CIRCLE_PAINT as never });
      m.addSource("route", { type: "geojson", data: routeGeoJSON(null) });
      m.addLayer({ id: "route-line", type: "line", source: "route", paint: ROUTE_LINE_PAINT as never });
      m.addSource("hazards", { type: "geojson", data: EMPTY_FC });
      m.addLayer({ id: "hazards-circle", type: "circle", source: "hazards", paint: HAZARD_CIRCLE_PAINT as never });
      m.addLayer({ id: "hazards-label", type: "symbol", source: "hazards", layout: HAZARD_LABEL_LAYOUT as never, paint: HARBOUR_LABEL_PAINT as never });
      m.addSource("harbours", { type: "geojson", data: EMPTY_FC });
      m.addLayer({ id: "harbours-circle", type: "circle", source: "harbours", paint: HARBOUR_CIRCLE_PAINT as never });
      m.addLayer({ id: "harbours-label", type: "symbol", source: "harbours", layout: HARBOUR_LABEL_LAYOUT as never, paint: HARBOUR_LABEL_PAINT as never });
      m.addSource("pending", { type: "geojson", data: pendingGeoJSON(null) });
      m.addLayer({ id: "pending-circle", type: "circle", source: "pending", paint: PENDING_CIRCLE_PAINT as never });
      m.addSource("spots", { type: "geojson", data: spotsGeoJSON([]) });
      for (const [name, mod] of Object.entries(PIN_IMAGES)) {
        const m0 = mod as unknown as string | { uri?: string; default?: string };
        const url = typeof m0 === "string" ? m0 : (m0.uri ?? m0.default ?? "");
        m.loadImage(url).then((img) => !m.hasImage(name) && m.addImage(name, img.data)).catch(() => undefined);
      }
      m.addLayer({ id: "spots-pin", type: "symbol", source: "spots", layout: SPOT_PIN_LAYOUT as never });
      m.addLayer({
        id: "spots-label", type: "symbol", source: "spots",
        layout: SPOT_LABEL_LAYOUT as never,
        paint: { "text-color": "#ffffff", "text-halo-color": "#07141f", "text-halo-width": 1.5 },
      });
      m.addSource("me", { type: "geojson", data: meGeoJSON(null) });
      m.addLayer({ id: "me-arrow", type: "fill", source: "me", filter: ARROW_FILTER as never, paint: ARROW_PAINT as never });
      m.addLayer({ id: "me-circle", type: "circle", source: "me", filter: DOT_FILTER as never, paint: ME_CIRCLE_PAINT as never });
      ready.current = true;
      syncRef.current();
    });
    m.on("moveend", () => {
      oceanVis(m);
      const c = m.getCenter(), b = m.getBounds();
      viewCb.current?.({ lng: c.lng, lat: c.lat, zoom: m.getZoom(), bounds: [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] });
    });
    m.on("click", (e: MapMouseEvent) => {
      const hit = m.queryRenderedFeatures(e.point, { layers: ready.current ? ["spots-pin", "harbours-circle", "hazards-circle"] : [] })[0];
      const id = hit?.properties?.id;
      const hi = hit?.layer?.id === "harbours-circle" ? hit.properties?.i : undefined;
      if (typeof id === "string") cb.current.onPressSpot(id);
      else if (typeof hi === "number") cb.current.onPressHarbour?.(hi);
      else if (hit?.layer?.id === "hazards-circle" && typeof hit.properties?.i === "number") cb.current.onPressHazard?.(hit.properties.i);
      else cb.current.onPressMap({ lat: e.lngLat.lat, lng: e.lngLat.lng });
    });
    m.on("mouseenter", "spots-pin", () => (m.getCanvas().style.cursor = "pointer"));
    m.on("mouseleave", "spots-pin", () => (m.getCanvas().style.cursor = ""));
    map.current = m;
    return () => {
      ready.current = false;
      m.remove();
      map.current = null;
    };
  }, []);

  // Keep sources and visibility in step with props (also once the style has loaded).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    const sync = () => {
      if (!ready.current) return;
      (m.getSource("spots") as GeoJSONSource | undefined)?.setData(spotsGeoJSON(spots, selectedId));
      (m.getSource("pending") as GeoJSONSource | undefined)?.setData(pendingGeoJSON(pending));
      (m.getSource("harbours") as GeoJSONSource | undefined)?.setData(harbours ?? EMPTY_FC);
      (m.getSource("hazards") as GeoJSONSource | undefined)?.setData(hazards ?? EMPTY_FC);
      (m.getSource("me") as GeoJSONSource | undefined)?.setData(meGeoJSON(me, heading));
      (m.getSource("route") as GeoJSONSource | undefined)?.setData(routeGeoJSON(route));
      (m.getSource("legs") as GeoJSONSource | undefined)?.setData(legsGeoJSON(legs));
      (m.getSource("track") as GeoJSONSource | undefined)?.setData(trackGeoJSON(track));
      (m.getSource("ring") as GeoJSONSource | undefined)?.setData(ringGeoJSON(ring, circle));
      (m.getSource("marks") as GeoJSONSource | undefined)?.setData(marksGeoJSON(marks));
      m.setLayoutProperty("seamarks-layer", "visibility", seamarks ? "visible" : "none");
      if (ocean && !m.getSource("ocean")) {
        m.addSource("ocean", { type: "raster", tiles: ocean.tiles, tileSize: ocean.tileSize, maxzoom: ocean.maxzoom });
        m.addLayer({ id: "ocean-layer", type: "raster", source: "ocean", paint: { "raster-opacity": 0.9 } }, aboveWater(m));
      }
      oceanOn.current = !!depth;
      shownDepth.current = depthData;
      oceanVis(m);
      const satUrl = satellite?.tiles[0] ?? "";
      const cur = m.getSource("satellite") as { tiles?: string[] } | undefined;
      if (cur && cur.tiles?.[0] !== satUrl) {
        m.removeLayer("satellite-layer");
        m.removeSource("satellite");
      }
      if (satellite && !m.getSource("satellite")) {
        m.addSource("satellite", { type: "raster", tiles: satellite.tiles, tileSize: satellite.tileSize, maxzoom: satellite.maxzoom });
        m.addLayer({ id: "satellite-layer", type: "raster", source: "satellite" }, "depth-fill");
      }
      const vis = depth && depthData ? "visible" : "none";
      for (const id of ["depth-fill", "depth-line", "depth-label"]) m.setLayoutProperty(id, "visibility", vis);
      // Relief images: one source per depth box, between the depth colours and the contours.
      const want = depth && depthData ? (relief ?? []) : [];
      for (const l of m.getStyle().layers ?? []) {
        if (l.id.startsWith("relief-") && !want.some((r) => `${r.id}-layer` === l.id)) m.removeLayer(l.id);
      }
      for (const id of Object.keys(m.getStyle().sources ?? {})) {
        if (id.startsWith("relief-") && !want.some((r) => r.id === id)) m.removeSource(id);
      }
      for (const r of want) {
        if (!m.getSource(r.id)) m.addSource(r.id, { type: "image", url: r.url, coordinates: r.coordinates });
        if (!m.getLayer(`${r.id}-layer`)) m.addLayer({ id: `${r.id}-layer`, type: "raster", source: r.id, paint: RELIEF_PAINT as never }, "depth-line");
      }
      if (depthData && sentDepth.current !== depthData) {
        sentDepth.current = depthData;
        (m.getSource("depth-bands") as GeoJSONSource | undefined)?.setData(depthData.bands);
        (m.getSource("depth-lines") as GeoJSONSource | undefined)?.setData(depthData.contours);
      }
    };
    syncRef.current = sync;
    sync();
  }, [spots, selectedId, pending, harbours, hazards, relief, seamarks, depth, depthData, satellite, ocean, me, heading, route, legs, marks, track, ring]);

  useEffect(() => {
    if (fit) map.current?.fitBounds(fitBox(fit) as [number, number, number, number], { padding: FIT_PADDING, duration: 800 });
  }, [fit]);
  useEffect(() => {
    if (drive && me) {
      map.current?.easeTo({ center: [me.lng, me.lat], bearing: drive.bearing, zoom: DRIVE.zoom, pitch: DRIVE.pitch, padding: DRIVE.padding, duration: 900 });
      return;
    }
    if (follow && me) map.current?.easeTo({ center: [me.lng, me.lat], duration: 600 });
  // Only on a new position: switching follow on must not cut the "fit both points" animation short.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, drive?.bearing]);
  const wasDriving = useRef(false);
  useEffect(() => {
    if (drive) wasDriving.current = true;
    else if (wasDriving.current) {
      wasDriving.current = false;
      map.current?.easeTo({ bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700 });
    }
  }, [drive]);

  useEffect(() => {
    if (focus) map.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 13, duration: 800 });
  }, [focus]);

  return (
    <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, direction: "ltr" }}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
    </View>
  );
});
