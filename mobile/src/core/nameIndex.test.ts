import { describe, expect, it } from "vitest";
import { indexKeys, indexWord } from "./coastNames";

describe("name index keys", () => {
  it("picks the telling word, not the generic one", () => {
    expect(indexWord("Isle of Wight")).toBe("wight");
    expect(indexWord("Montauk")).toBe("montauk");
    expect(indexWord("جزيرة كابري")).toBe("كابري");
    expect(indexWord("island")).toBe("island");
    expect(indexWord("x")).toBe(null);
  });
  it("hex keys, three letters then two then one (same as name_index.py)", () => {
    expect(indexKeys("wight")).toEqual(["77-69-67", "77-69", "77"]);
    expect(indexKeys("كابري")[1]).toBe("643-627");
  });
});
