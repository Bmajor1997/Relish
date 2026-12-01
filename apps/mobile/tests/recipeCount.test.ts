// The recipe count is shown rounded down to the hundred with a plus, so it stays true as recipes are added.
import { describe, expect, it } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { rounded_count } from "../src/recipes/recipeCount";

describe("rounded_count", () => {
  it("rounds down to the hundred and adds a plus", () => {
    expect(rounded_count(702)).toBe("700+");
    expect(rounded_count(799)).toBe("700+");
    expect(rounded_count(800)).toBe("800+");
    expect(rounded_count(950)).toBe("900+");
    expect(rounded_count(1000)).toBe("1,000+");
    expect(rounded_count(1234)).toBe("1,200+");
  });

  it("shows small or odd numbers as they are, never a negative or NaN", () => {
    expect(rounded_count(42)).toBe("42");
    expect(rounded_count(0)).toBe("0");
    expect(rounded_count(-3)).toBe("0");
    expect(rounded_count(Number.NaN)).toBe("0");
  });

  it("never claims more than the app has", () => {
    const shown = Number(rounded_count(COLLECTION.length).replace(/[^0-9]/g, ""));
    expect(shown).toBeLessThanOrEqual(COLLECTION.length);
    expect(COLLECTION.length - shown).toBeLessThan(100);
  });
});
