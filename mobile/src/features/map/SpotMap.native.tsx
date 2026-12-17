import { circle } from "../../core/track";
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { StyleSheet } from "react-native";
import { Camera, GeoJSONSource, ImageSource, Images, Layer, Map, RasterSource, type CameraRef, type MapRef } from "@maplibre/maplibre-react-native";
import {
  BASE_STYLE, GULF_START, DEPTH_FILL_PAINT, CONTOUR_PAINT, CONTOUR_LABEL_LAYOUT, CONTOUR_LABEL_PAINT, EMPTY_FC, ME_CIRCLE_PAINT, PENDING_CIRCLE_PAINT, ROUTE_LINE_PAINT, SEAMARK_TILES, PIN_IMAGES, SPOT_PIN_LAYOUT, SPOT_LABEL_LAYOUT, HARBOUR_CIRCLE_PAINT, HARBOUR_LABEL_LAYOUT, HARBOUR_LABEL_PAINT, RELIEF_PAINT, HAZARD_CIRCLE_PAINT, HAZARD_LABEL_LAYOUT,
  FIT_PADDING, fitBox, meGeoJSON, pendingGeoJSON, routeGeoJSON, spotsGeoJSON, type SpotMapProps,
  CAR_FILTER, SEA_FILTER, TRACK_PAINT, RING_FILL_PAINT, RING_LINE_PAINT, trackGeoJSON, ringGeoJSON, ARROW_FILTER, DOT_FILTER, ARROW_PAINT, DRIVE, CAR_LINE_PAINT, SEA_LINE_PAINT, MARK_CIRCLE_PAINT, WATER_LAYER, esriOff, legsGeoJSON, marksGeoJSON, type SpotMapHandle,
} from "./mapConfig";

export default forwardRef<SpotMapHandle, SpotMapProps>(function SpotMap(
  { spots, selectedId, pending, seamarks, depth, depthData, satellite, ocean, focus, home, me, route, follow, fit, legs, marks, drive, heading, track, ring, relief, hazards, onPressHazard, harbours, onPressHarbour, onPressMap, onPressSpot, onView },
  ref,
) {
  const cam = useRef<CameraRef>(null);
  const map = useRef<MapRef>(null);
  useImperativeHandle(ref, () => ({
    bounds: async () => {
      try {
        const b = await map.current?.getBounds();
        return b ? [b[0], b[1], b[2], b[3]] : null;
      } catch {
        return null;
      }
    },
    waterAt: async (pts) =>
      Promise.all(
        pts.map(async (p) => {
          try {
            const px = await map.current?.project([p.lng, p.lat]);
            if (!px) return null;
            const f = await map.current?.queryRenderedFeatures(px, { layers: [WATER_LAYER] });
            return f ? f.length > 0 : null;
          } catch {
            return null;
          }
        }),
      ),
  }));
  useEffect(() => {
    if (focus) cam.current?.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 13, duration: 800 });
  }, [focus]);
  useEffect(() => {
    if (fit) cam.current?.fitBounds(fitBox(fit), { padding: FIT_PADDING, duration: 800 });
  }, [fit]);
  useEffect(() => {
    if (drive && me) {
      cam.current?.easeTo({ center: [me.lng, me.lat], bearing: drive.bearing, zoom: DRIVE.zoom, pitch: DRIVE.pitch, padding: DRIVE.padding, duration: 900 });
      return;
    }
    if (follow && me) cam.current?.easeTo({ center: [me.lng, me.lat], duration: 600 });
  // Only on a new position: switching follow on must not cut the "fit both points" animation short.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [me, drive?.bearing]);
  // Leaving drive mode: flat, north up.
  const wasDriving = useRef(false);
  useEffect(() => {
    if (drive) wasDriving.current = true;
    else if (wasDriving.current) {
      wasDriving.current = false;
      if (me) cam.current?.easeTo({ center: [me.lng, me.lat], bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 700 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drive]);

  const start = home ? { lng: home.lng, lat: home.lat, zoom: home.zoom ?? 10 } : { lng: GULF_START.center[0], lat: GULF_START.center[1], zoom: GULF_START.zoom };
  const [view, setView] = useState(start);

  return (
    <Map
      ref={map}
      style={StyleSheet.absoluteFill}
      mapStyle={BASE_STYLE}
      // Under RTL the native SDK mirrors left/right, so we keep everything on the same (start) edge,
      // stacked below the sea-marks pill, and leave the bottom free for the sheet.
      compass
      compassPosition={{ top: 120, left: 12 }}
      scaleBar={false}
      attribution
      attributionPosition={{ top: 180, left: 12 }}
      logoPosition={{ top: 210, left: 12 }}
      onRegionDidChange={(e) => {
        const { center, zoom, bounds } = e.nativeEvent;
        setView({ lng: center[0], lat: center[1], zoom });
        onView?.({ lng: center[0], lat: center[1], zoom, bounds: bounds ?? null });
      }}
      onPress={(e) => {
        const [lng, lat] = e.nativeEvent.lngLat;
        onPressMap({ lat, lng });
      }}
    >
      <Camera ref={cam} initialViewState={{ center: home ? [home.lng, home.lat] : GULF_START.center, zoom: home?.zoom ?? GULF_START.zoom }} />
      {depth && ocean && !esriOff(depthData, view.lng, view.lat, view.zoom) && (
        <RasterSource id="ocean" tiles={ocean.tiles} tileSize={ocean.tileSize} maxzoom={ocean.maxzoom}>
          <Layer id="ocean-layer" type="raster" afterId={WATER_LAYER} paint={{ "raster-opacity": 0.9 }} />
        </RasterSource>
      )}
      {satellite && (
        <RasterSource key={satellite.tiles[0]} id="satellite" tiles={satellite.tiles} tileSize={satellite.tileSize} maxzoom={satellite.maxzoom}>
          <Layer id="satellite-layer" type="raster" paint={{ "raster-opacity": 1 }} />
        </RasterSource>
      )}
      {depth && depthData && (
        <GeoJSONSource id="depth-bands" data={depthData.bands} tolerance={0.6}>
          <Layer id="depth-fill" type="fill" paint={DEPTH_FILL_PAINT as never} />
        </GeoJSONSource>
      )}
      {depth &&
        depthData &&
        relief?.map((r) => (
          <ImageSource key={r.id} id={r.id} url={r.url} coordinates={r.coordinates}>
            <Layer id={`${r.id}-layer`} type="raster" afterId="depth-fill" paint={RELIEF_PAINT as never} />
          </ImageSource>
        ))}
      {depth && depthData && (
        <GeoJSONSource id="depth-lines" data={depthData.contours ?? EMPTY_FC}>
          <Layer id="depth-line" type="line" paint={CONTOUR_PAINT as never} />
          <Layer id="depth-label" type="symbol" minzoom={10} layout={CONTOUR_LABEL_LAYOUT as never} paint={CONTOUR_LABEL_PAINT as never} />
        </GeoJSONSource>
      )}
      {seamarks && (
        <RasterSource id="seamarks" tiles={SEAMARK_TILES} tileSize={256} maxzoom={18}>
          <Layer id="seamarks-layer" type="raster" paint={{ "raster-opacity": 1 }} />
        </RasterSource>
      )}
      <GeoJSONSource id="ring" data={ringGeoJSON(ring, circle)}>
        <Layer id="ring-fill" type="fill" paint={RING_FILL_PAINT as never} />
        <Layer id="ring-line" type="line" paint={RING_LINE_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource id="track" data={trackGeoJSON(track)}>
        <Layer id="track-line" type="line" paint={TRACK_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource id="legs" data={legsGeoJSON(legs)}>
        <Layer id="legs-car" type="line" filter={CAR_FILTER as never} paint={CAR_LINE_PAINT as never} />
        <Layer id="legs-sea" type="line" filter={SEA_FILTER as never} paint={SEA_LINE_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource id="marks" data={marksGeoJSON(marks)}>
        <Layer id="marks-circle" type="circle" paint={MARK_CIRCLE_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource id="route" data={routeGeoJSON(route)}>
        <Layer id="route-line" type="line" paint={ROUTE_LINE_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource
        id="hazards"
        data={hazards ?? EMPTY_FC}
        onPress={(e) => {
          const i = Number(e.nativeEvent.features?.[0]?.properties?.i);
          if (Number.isInteger(i) && i >= 0) {
            e.stopPropagation();
            onPressHazard?.(i);
          }
        }}
      >
        <Layer id="hazards-circle" type="circle" paint={HAZARD_CIRCLE_PAINT as never} />
        <Layer id="hazards-label" type="symbol" layout={HAZARD_LABEL_LAYOUT as never} paint={HARBOUR_LABEL_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource
        id="harbours"
        data={harbours ?? EMPTY_FC}
        onPress={(e) => {
          // Without stopPropagation the tap also reaches the map, which opens a "new point" card instead.
          const i = Number(e.nativeEvent.features?.[0]?.properties?.i);
          if (Number.isInteger(i) && i >= 0) {
            e.stopPropagation();
            onPressHarbour?.(i);
          }
        }}
      >
        <Layer id="harbours-circle" type="circle" paint={HARBOUR_CIRCLE_PAINT as never} />
        <Layer id="harbours-label" type="symbol" layout={HARBOUR_LABEL_LAYOUT as never} paint={HARBOUR_LABEL_PAINT as never} />
      </GeoJSONSource>
      <Images images={PIN_IMAGES as never} />
      <GeoJSONSource id="pending" data={pendingGeoJSON(pending)}>
        <Layer id="pending-circle" type="circle" paint={PENDING_CIRCLE_PAINT as never} />
      </GeoJSONSource>
      <GeoJSONSource
        id="spots"
        data={spotsGeoJSON(spots, selectedId)}
        onPress={(e) => {
          const id = e.nativeEvent.features?.[0]?.properties?.id;
          if (typeof id === "string") {
            e.stopPropagation();
            onPressSpot(id);
          }
        }}
      >
        <Layer id="spots-pin" type="symbol" layout={SPOT_PIN_LAYOUT as never} />
        <Layer
          id="spots-label"
          type="symbol"
          layout={SPOT_LABEL_LAYOUT as never}
          paint={{ "text-color": "#ffffff", "text-halo-color": "#07141f", "text-halo-width": 1.5 } as never}
        />
      </GeoJSONSource>
      <GeoJSONSource id="me" data={meGeoJSON(me, heading)}>
        <Layer id="me-arrow" type="fill" filter={ARROW_FILTER as never} paint={ARROW_PAINT as never} />
        <Layer id="me-circle" type="circle" filter={DOT_FILTER as never} paint={ME_CIRCLE_PAINT as never} />
      </GeoJSONSource>
    </Map>
  );
});
