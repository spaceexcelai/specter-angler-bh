// How much real data the app has for the part of the sea on screen. Worked out from what is
// actually loaded, never a marketing guess: an empty layer says "no data here", not "no danger".
import { GULF_BOX, inBox } from "./depth";

export type Level = "good" | "fair" | "low" | "none" | "zoom";
export type QualityRow = { key: "depth" | "tide" | "harb" | "haz"; level: Level };

export function rateArea(a: {
  lat: number;
  lng: number;
  zoom: number;
  depthCovered: boolean;
  harbours: number | null; // null when the layer is off or the map is too far out
  hazards: number | null;
}): QualityRow[] {
  const gulf = inBox(GULF_BOX, a.lng, a.lat);
  const count = (n: number | null): Level => (n == null ? "zoom" : n >= 5 ? "good" : n >= 1 ? "fair" : "none");
  return [
    { key: "depth", level: a.depthCovered ? (gulf ? "good" : "fair") : "none" },
    { key: "tide", level: gulf ? "good" : "fair" },
    { key: "harb", level: count(a.harbours) },
    { key: "haz", level: count(a.hazards) },
  ];
}

/** One word for the whole area: the weakest of the rows that could be measured. */
export function overall(rows: QualityRow[]): Level {
  const order: Level[] = ["none", "low", "fair", "good"];
  const known = rows.filter((r) => r.level !== "zoom");
  if (!known.length) return "zoom";
  return known.reduce<Level>((w, r) => (order.indexOf(r.level) < order.indexOf(w) ? r.level : w), "good");
}
