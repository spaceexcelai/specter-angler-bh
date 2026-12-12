// A set of 5° OpenStreetMap tiles (harbours, wrecks...) from a GitHub release in angler-data:
// fetched for the coast in view, parsed once, kept on the phone by packLoader.
import type { Box } from "./depth";
import { depthKeys } from "./worldDepth";

type Loader = { load(key: string): Promise<Uint8Array | null>; drop(key: string): void };

export function osmPack<T>(o: { base: string; dir: string; minZoom: number; parse: (gz: Uint8Array) => T[] }) {
  let loader: Promise<Loader> | null = null;
  const getLoader = () => (loader ??= import("./packLoad").then((m) => m.packLoader(o.base, o.dir)));
  const tiles = new Map<string, T[]>();
  const loading = new Map<string, Promise<void>>();
  let last: { k: string; list: T[] } | null = null;

  function loadTile(key: string): Promise<void> {
    if (tiles.has(key)) return Promise.resolve();
    let p = loading.get(key);
    if (!p) {
      p = (async () => {
        const l = await getLoader();
        const gz = await l.load(key);
        if (!gz) return; // none there, or offline: try again on a later look
        try {
          tiles.set(key, o.parse(gz));
        } catch {
          l.drop(key); // a cut download: fetch it again next time
        }
      })().finally(() => loading.delete(key));
      loading.set(key, p);
    }
    return p;
  }

  let all: { n: number; list: T[] } | null = null;
  return {
    /** Every item in the tiles loaded so far (for searching what the map has already fetched). */
    loaded(): T[] {
      if (all?.n !== tiles.size) all = { n: tiles.size, list: [...tiles.values()].flat() };
      return all.list;
    },
    /** Items around the view (up to 4 tiles), or null when zoomed out or nothing is there. */
    async forView(lng: number, lat: number, zoom: number, view?: Box | null): Promise<T[] | null> {
      if (zoom < o.minZoom) return null;
      const keys = depthKeys(lng, lat, view);
      await Promise.all(keys.map(loadTile));
      const have = keys.filter((k) => tiles.get(k)?.length);
      if (!have.length) return null;
      const k = have.join("|");
      if (last?.k !== k) last = { k, list: have.flatMap((x) => tiles.get(x) ?? []) };
      return last.list;
    },
    reset() {
      all = null;
      tiles.clear();
      loading.clear();
      last = null;
    },
  };
}
