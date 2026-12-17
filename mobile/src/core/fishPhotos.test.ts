import { describe, expect, it } from "vitest";
import { parseSpecies, speciesFor } from "./fishPhotos";

const s = (o: object) => ({ id: 1, sci: "Epinephelus coioides", en: "Orange-spotted Grouper", ar: "هامور", seas: ["gulf"], photo: "1.jpg", credit: "(c) A", license: "cc-by", obs: 5, ...o });

describe("fish photos index", () => {
  it("keeps only well-formed rows with an allowed licence", () => {
    const l = parseSpecies({ species: [s({}), s({ id: 2, license: "cc-by-nc" }), s({ id: 3, photo: "../x.jpg" }), null, s({ id: "x" })] });
    expect(l.map((x) => x.id)).toEqual([1]);
    expect(parseSpecies(null)).toEqual([]);
  });
  it("filters by sea and by any name, most observed first", () => {
    const l = [s({}), s({ id: 2, sci: "Lutjanus argentimaculatus", en: "Mangrove Red Snapper", ar: "", obs: 9, seas: ["gulf", "redsea"] }), s({ id: 3, sci: "Gadus morhua", en: "Atlantic Cod", ar: "", seas: ["atl_e"] })];
    expect(speciesFor(l, "gulf", "").map((x) => x.id)).toEqual([2, 1]);
    expect(speciesFor(l, "all", "cod").map((x) => x.id)).toEqual([3]);
    expect(speciesFor(l, "gulf", "هامور").map((x) => x.id)).toEqual([1]);
    expect(speciesFor(l, "redsea", "snapper").map((x) => x.id)).toEqual([2]);
  });
});
