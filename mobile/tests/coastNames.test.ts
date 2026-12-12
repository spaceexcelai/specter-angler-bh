import { gzipSync, strToU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { coastNamesForView, loadedCoastNames, parsePlaceTile } from "../src/core/coastNames";
import { searchPlaces } from "../src/core/search";

describe("world coastal names", () => {
  it("parses a tile, drops broken rows and what the bundled Gulf list already has", () => {
    const rows = parsePlaceTile(
      gzipSync(strToU8(JSON.stringify({ rows: [["", "Brownsea Island", 50.69, -1.96, "جزيرة"], ["", "", 1, 1, "جزيرة"], ["جزيرة أم النعسان", "Umm an Nasan", 26.15, 50.4, "جزيرة"]] }))),
    );
    expect(rows.map((r) => r[1])).toEqual(["Brownsea Island"]);
    expect(searchPlaces(rows, "brownsea")[0].lat).toBeCloseTo(50.69, 1);
  });
  it("is quiet with no download (web, tests)", async () => {
    expect(await coastNamesForView(-1.9, 50.7, 9)).toBeNull();
    expect(loadedCoastNames()).toEqual([]);
  });
});

import { tileKeys } from "../src/core/osmPack";
describe("tile keys", () => {
  it("names 5° and 10° tiles by their south-west corner, negative ones too", () => {
    expect(tileKeys(-1.9, 50.7, null, 10)).toEqual(["50_-10"]);
    expect(tileKeys(151.2, -33.8, null, 10)).toEqual(["-40_150"]);
    expect(tileKeys(50.5, 26.2, null, 5)).toEqual(["25_50"]);
    expect(tileKeys(9.9, 49.9, [9.5, 49.5, 10.5, 50.5], 10).sort()).toEqual(["40_0", "40_10", "50_0", "50_10"]);
  });
});
