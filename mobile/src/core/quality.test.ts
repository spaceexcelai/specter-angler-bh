import { describe, expect, it } from "vitest";
import { overall, rateArea } from "./quality";

describe("rateArea", () => {
  it("rates Bahrain with data as good", () => {
    const r = rateArea({ lat: 26.2, lng: 50.6, zoom: 10, depthCovered: true, harbours: 12, hazards: 6 });
    expect(r.map((x) => x.level)).toEqual(["good", "good", "good", "good"]);
    expect(overall(r)).toBe("good");
  });
  it("never reads an empty layer as safe", () => {
    const r = rateArea({ lat: 40, lng: -70, zoom: 10, depthCovered: false, harbours: 0, hazards: null });
    expect(r.find((x) => x.key === "harb")!.level).toBe("none");
    expect(r.find((x) => x.key === "haz")!.level).toBe("zoom");
    expect(overall(r)).toBe("none");
  });
});
