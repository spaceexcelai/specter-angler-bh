// Real photos and the wider species list for the fish guide (release fish-photos-v1): the saltwater
// fishes of each sea from iNaturalist, each photo under CC0, CC BY or CC BY-SA with its credit.
export const FISH_BASE = "https://github.com/spaceexcelai/angler-data/releases/download/fish-photos-v1";

export type Species = { id: number; sci: string; en: string; ar: string; seas: string[]; photo: string; credit: string; license: string; guide?: 1; obs: number };

export const photoUrl = (s: Pick<Species, "photo">) => `${FISH_BASE}/${s.photo}`;
export const pageUrl = (s: Pick<Species, "id">) => `https://www.inaturalist.org/taxa/${s.id}`;
export const LICENSE_NAME: Record<string, string> = { cc0: "CC0", "cc-by": "CC BY", "cc-by-sa": "CC BY-SA" };

/** Keeps only well-formed rows (the file comes from the network). */
export function parseSpecies(json: unknown): Species[] {
  const list = (json as { species?: unknown[] })?.species;
  if (!Array.isArray(list)) return [];
  return list.filter((r): r is Species => {
    const s = r as Species;
    return !!s && Number.isFinite(s.id) && typeof s.sci === "string" && typeof s.photo === "string" && /^\d+\.jpg$/.test(s.photo) && Array.isArray(s.seas) && !!LICENSE_NAME[s.license];
  });
}

const fold = (s: string) => s.toLowerCase().replace(/[\u064B-\u0652\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

/** Species of a sea (or all), most observed first, matching the typed text in any of the names. */
export function speciesFor(list: Species[], sea: string, q: string): Species[] {
  const t = fold(q.trim());
  return list
    .filter((s) => sea === "all" || s.seas.includes(sea))
    .filter((s) => !t || [s.ar, s.en, s.sci].some((n) => n && fold(n).includes(t)))
    .sort((a, b) => b.obs - a.obs);
}

let cache: Promise<Species[]> | null = null;
/** The species list: kept on the phone, refreshed monthly; empty when never fetched and offline. */
export function loadSpecies(): Promise<Species[]> {
  cache ??= import("./fishIndex").then((m) => m.fishIndex(FISH_BASE)).then(parseSpecies).then((l) => {
    if (!l.length) cache = null;
    return l;
  }).catch(() => ((cache = null), []));
  return cache;
}
