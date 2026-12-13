import { describe, expect, it } from "vitest";
import { incomeName } from "./income";

describe("income labels", () => {
  it("labels both star-club royalty streams", () => {
    expect(incomeName("FIVE_STAR_ROYALTY")).toBe("Phoenix Club royalty");
    expect(incomeName("STAR_CLUB_ROYALTY")).toBe("Rank club royalty");
    expect(incomeName("SINGLE_LEG_INCOME")).toBe("Single-Leg income");
  });
});
