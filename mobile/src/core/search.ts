// Map search: coordinates typed by hand, and place results from Photon (OpenStreetMap data).
import type { LatLng } from "./geo";
import { IS_AR, LANG, tt } from "../i18n";

export type Hit = { name: string; sub: string; lat: number; lng: number; kind: "spot" | "coords" | "place"; big?: boolean };

const toAscii = (s: string) => s.replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/٫/g, ".").replace(/،/g, ",");

/** "26.21, 50.61", "26 12.6N 50 36.6E", "N26°12.600' E050°36.600'" -> point in the Gulf region, or null. */
export function parseCoords(text: string): LatLng | null {
  const t = toAscii(text).toUpperCase().replace(/[°'"′″]/g, " ");
  const parts = t.match(/[NS]?\s*-?\d+(?:\.\d+)?(?:\s+\d+(?:\.\d+)?)?\s*[NSEW]?/g)?.map((p) => p.trim()).filter(Boolean);
  if (!parts || parts.length !== 2) return null;
  const val = (p: string) => {
    const hemi = (p.match(/[NSEW]/) ?? [""])[0];
    const nums = p.replace(/[NSEW]/g, "").trim().split(/\s+/).map(Number);
    let v = Math.abs(nums[0]) + (nums[1] ?? 0) / 60;
    if (nums[0] < 0 || hemi === "S" || hemi === "W") v = -v;
    return { v, hemi };
  };
  let [a, b] = parts.map(val);
  if (a.hemi === "E" || a.hemi === "W" || b.hemi === "N" || b.hemi === "S") [a, b] = [b, a];
  const lat = a.v, lng = b.v;
  if (!isFinite(lat) || !isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

type PhotonFeature = { geometry: { coordinates: [number, number] }; properties: Record<string, string | undefined> };

export function photonHits(json: { features?: PhotonFeature[] }): Hit[] {
  const seen = new Set<string>();
  const out: Hit[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    const name = p.name ?? p.street;
    if (!name) continue;
    const sub = [p.city ?? p.district ?? p.county, p.state, p.country].filter((x, i, a) => x && x !== name && a.indexOf(x) === i).join(tt("، "));
    const key = `${name}|${sub}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const hit: Hit = { name, sub, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], kind: "place" };
    // A country, region or city ranks above streets and small places of the same name.
    if (p.type === "country" || p.type === "state" || p.type === "city") hit.big = true;
    out.push(hit);
  }
  return out;
}

/** Worldwide, results near the angler first. */
export const photonUrl = (q: string, near?: LatLng) =>
  `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=8` +
  (near ? `&lat=${near.lat.toFixed(3)}&lon=${near.lng.toFixed(3)}` : "");

// ---- Offline coastal places (bundled from OpenStreetMap) ----
export type PlaceRow = [string, string, number, number, string];

/** Arabic letters folded so "جزيره" finds "جزيرة" and "الحد" finds "حد". */
export const fold = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/\s+/g, " ")
    .trim();

export const noAl = (w: string) => (w.startsWith("ال") && w.length > 3 ? w.slice(2) : w);

/** Best matches: whole-word and prefix hits first, then contains; nearer places win ties. */
export function searchPlaces(rows: PlaceRow[], q: string, near?: LatLng, limit = 8): Hit[] {
  const fq = fold(q);
  if (fq.length < 2) return [];
  const words = fq.split(" ").map(noAl);
  const scored: { r: PlaceRow; s: number }[] = [];
  for (const r of rows) {
    const names = [fold(r[0]), fold(r[1])];
    let best = 0;
    for (const n of names) {
      if (!n) continue;
      const nw = n.split(" ").map(noAl);
      if (!words.every((w) => nw.some((x) => x.startsWith(w)) || n.includes(w))) continue;
      let sc = 1;
      if (n === fq || nw.join(" ") === words.join(" ")) sc = 4;
      else if (words.every((w) => nw.includes(w))) sc = 3;
      else if (words.every((w) => nw.some((x) => x.startsWith(w)))) sc = 2;
      best = Math.max(best, sc);
    }
    if (!best) continue;
    // Sea features rank above streets and villages of the same name.
    const sea = /جزير|جزر|شعاب|فشت|رأس|خليج|شاطئ|مرسى|منزل|ميناء|رصيف|كاسر|منارة|صيد|مضيق/.test(r[4]) ? 1.5 : 0;
    scored.push({ r, s: best + sea });
  }
  const d = (r: PlaceRow) => (near ? Math.hypot(r[2] - near.lat, (r[3] - near.lng) * Math.cos((near.lat * Math.PI) / 180)) : 0);
  scored.sort((a, b) => b.s - a.s || d(a.r) - d(b.r));
  const plain = (t: string) => t.replace(/[\u064B-\u0652]/g, "");
  return scored.slice(0, limit).map(({ r }) => ({
    name: IS_AR ? plain(r[0]) || r[1] : r[1] || plain(r[0]),
    sub: [r[4] ? tt(r[4]) : "", r[0] && r[1] && r[1] !== r[0] ? (IS_AR ? r[1] : plain(r[0])) : ""].filter(Boolean).join(" · "),
    lat: r[2],
    lng: r[3],
    kind: "place" as const,
  }));
}

/** Everyday names for countries whose listed name people rarely type (Arabic and English). */
export const COUNTRY_AKA: Record<string, string[]> = {
  us: ["امريكا", "اميركا", "امريكا الشماليه", "الولايات المتحده الامريكيه", "america", "usa", "united states"],
  gb: ["بريطانيا", "انجلترا", "انكلترا", "اسكتلندا", "britain", "england", "uk", "united kingdom", "scotland"],
  ae: ["الامارات", "الامارات العربيه المتحده", "uae", "emirates"],
  sa: ["المملكه", "المملكه العربيه السعوديه", "ksa", "saudi", "saudi arabia"],
  bh: ["bahrain"], kw: ["kuwait"], qa: ["qatar"], om: ["عمان", "oman"],
  eg: ["egypt"], jo: ["jordan"], ma: ["morocco"], tr: ["turkey", "turkiye"], gr: ["greece"], it: ["italy"], fr: ["france"],
  es: ["اسبانيا", "spain"], pt: ["portugal"], de: ["المانيا", "germany"], nl: ["holland", "netherlands"], ru: ["russia"],
  in: ["india"], pk: ["pakistan"], lk: ["ceylon", "sri lanka"], mv: ["المالديف", "maldives"], th: ["thailand"], my: ["malaysia"],
  sg: ["singapore"], id: ["indonesia"], ph: ["philippines"], vn: ["vietnam"], cn: ["china"], jp: ["japan"],
  kr: ["كوريا", "korea", "south korea"], au: ["استراليا", "australia"], nz: ["new zealand"], za: ["south africa"],
  ca: ["canada"], mx: ["mexico"], br: ["brazil"], ar: ["argentina"], bs: ["البهاما", "bahamas"], mu: ["mauritius"], sc: ["seychelles"],
};

const keyOf = (s: string) => fold(s).split(" ").map(noAl).join(" ");

/** Countries typed by name go to the country's fishing coast, ahead of a same-named island or street. */
export function countryHits(countries: { id?: string; name: string; lat: number; lng: number; region: string }[], q: string): Hit[] {
  const fq = keyOf(q);
  if (fq.length < 3) return [];
  const out: { h: Hit; exact: boolean }[] = [];
  for (const c of countries) {
    const names = [c.name, ...(c.id ? COUNTRY_AKA[c.id] ?? [] : [])].map(keyOf);
    const exact = names.includes(fq);
    if (exact || names.some((n) => n.startsWith(fq))) out.push({ h: { name: c.name, sub: c.region, lat: c.lat, lng: c.lng, kind: "place", big: true }, exact });
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, 3).map((x) => x.h);
}

// ---- Major coastal cities worldwide, offline, so a city name works even when the online search is slow ----
export type CityRow = [string, string, number, number, string];

/** "نيويورك" or "new york" goes to the city, ahead of a same-named island or shop. */
export function cityHits(rows: CityRow[], q: string, limit = 3): Hit[] {
  const fq = keyOf(q);
  if (fq.length < 3) return [];
  const out: { h: Hit; exact: boolean }[] = [];
  for (const [ar, en, lat, lng, country] of rows) {
    const names = [keyOf(ar), keyOf(en)];
    const exact = names.includes(fq);
    if (exact || names.some((n) => n.startsWith(fq))) {
      out.push({ h: { name: IS_AR ? ar : en, sub: tt(country), lat, lng, kind: "place", big: true }, exact });
    }
  }
  return out.sort((a, b) => Number(b.exact) - Number(a.exact)).slice(0, limit).map((x) => x.h);
}

type NominatimRow = { lat: string; lon: string; name?: string; display_name: string; place_rank?: number };
export const nominatimUrl = (q: string) =>
  `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(q)}&format=jsonv2&limit=8&accept-language=${IS_AR ? "ar" : LANG + ",en"}`;
export const nominatimHits = (rows: NominatimRow[]): Hit[] =>
  rows.map((r) => {
    const parts = r.display_name.split(/,\s*/);
    // place_rank: 4 country, 8 state, 12-16 city or town.
    const big = r.place_rank != null && r.place_rank <= 16;
    return { name: r.name || parts[0], sub: parts.slice(1, 3).join(tt("، ")), lat: +r.lat, lng: +r.lon, kind: "place" as const, ...(big ? { big } : {}) };
  });
