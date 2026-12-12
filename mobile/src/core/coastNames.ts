// Coastal place names worldwide for offline search (islands, capes, bays, beaches, reefs, coastal
// towns), from GeoNames (CC BY 4.0), built by tools/places/geonames.py in spaceexcelai/angler-data. The tiles
// around the map view are fetched and kept on the phone; search then finds them with no signal.
// The Gulf and Arabia keep their richer bundled list (data/places/gulf.json).
import { gunzipSync, strFromU8 } from "fflate";
import type { Box } from "./depth";
import { osmPack } from "./osmPack";
import type { PlaceRow } from "./search";

export const PLACE_PACKS = "https://github.com/spaceexcelai/angler-data/releases/download/places-osm-v1";
/** The area the bundled list already covers (south, west, north, east). */
const BUNDLED: [number, number, number, number] = [12, 34, 32, 62];
const inBundled = (lat: number, lng: number) => lat >= BUNDLED[0] && lat <= BUNDLED[2] && lng >= BUNDLED[1] && lng <= BUNDLED[3];

export function parsePlaceTile(gz: Uint8Array): PlaceRow[] {
  const { rows } = JSON.parse(strFromU8(gunzipSync(gz))) as { rows: PlaceRow[] };
  return rows.filter(
    (r) => Array.isArray(r) && (r[0] || r[1]) && Number.isFinite(r[2]) && Number.isFinite(r[3]) && !inBundled(r[2], r[3]),
  );
}

// 10° tiles: a release holds at most 1,000 files, and 5° tiles of names would need about 1,300.
const pack = osmPack({ base: PLACE_PACKS, dir: "places10", minZoom: 5, parse: parsePlaceTile, tile: 10 });
/** Fetch (or read from the phone) the names around the view. */
export const coastNamesForView = (lng: number, lat: number, zoom: number, view?: Box | null) => pack.forView(lng, lat, zoom, view);
/** Every coastal name fetched so far, for the search box. */
export const loadedCoastNames = () => pack.loaded();
