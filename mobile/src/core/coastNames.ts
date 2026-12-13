// Coastal place names worldwide for offline search (islands, capes, bays, beaches, reefs, coastal
// towns), from GeoNames (CC BY 4.0), built by tools/places/geonames.py in spaceexcelai/angler-data. The tiles
// around the map view are fetched and kept on the phone; search then finds them with no signal.
// The Gulf and Arabia keep their richer bundled list (data/places/gulf.json).
import { gunzipSync, strFromU8 } from "fflate";
import type { Box } from "./depth";
import { osmPack } from "./osmPack";
import { fold, noAl, type PlaceRow } from "./search";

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

// ---- Search index: the same names bucketed by the first letters of each word (names-idx-v1), so a
// typed name is found anywhere in the world, not only where the map has already been. ----
export const NAME_INDEX = "https://github.com/spaceexcelai/angler-data/releases/download/names-idx-v1";
const GENERIC = new Set(["island", "isle", "islands", "point", "bay", "cape", "beach", "port", "reef", "harbour", "harbor", "lake", "saint", "jazirat", "jazireh", "ras", "جزيره", "جزر", "راس", "خليج", "شاطي", "شاطئ", "ميناء", "مرسي"]);

/** The word of the query to look up: the longest one that is not a generic word like "island". */
export function indexWord(q: string): string | null {
  const ws = fold(q).split(" ").map(noAl).filter((w) => w.length >= 2);
  if (!ws.length) return null;
  const pick = ws.filter((w) => !GENERIC.has(w));
  return (pick.length ? pick : ws).sort((a, b) => b.length - a.length)[0];
}
/** Bucket keys to try, most specific first: three letters, two, then one. */
export const indexKeys = (w: string) =>
  [3, 2, 1].filter((n) => w.length >= n).map((n) => [...w.slice(0, n)].map((c) => c.codePointAt(0)!.toString(16)).join("-"));

let idxLoader: Promise<{ load(k: string): Promise<Uint8Array | null>; drop(k: string): void }> | null = null;
const buckets = new Map<string, PlaceRow[]>();

/** Names whose words start like the query's main word (downloaded once, then kept on the phone). */
export async function indexedNames(q: string): Promise<PlaceRow[]> {
  const w = indexWord(q);
  if (!w || w.length < 2) return [];
  idxLoader ??= import("./packLoad").then((m) => m.packLoader(NAME_INDEX, "names-idx"));
  const l = await idxLoader;
  for (const k of indexKeys(w)) {
    const have = buckets.get(k);
    if (have) return have;
    const gz = await l.load(k);
    if (!gz) continue; // no such bucket, or offline and never fetched
    try {
      const rows = parsePlaceTile(gz);
      buckets.set(k, rows);
      return rows;
    } catch {
      l.drop(k);
    }
  }
  return [];
}
