import { describe, expect, it } from "vitest";
import { serving_words } from "../src/log/estimate";
import { estimate_nutrient_parts } from "../src/log/extras";

describe("serving_words", () => {
  it("says the count once, in plain words, at the amount chosen", () => {
    expect(serving_words({ quantity: 1, unit: "egg", name: "eggs" })).toBe("1 egg");
    expect(serving_words({ quantity: 1, unit: "large egg", name: "large egg" })).toBe("1 large egg");
    expect(serving_words({ quantity: 1, unit: "large egg", name: "large egg" }, 2)).toBe("2 large eggs");
    expect(serving_words({ quantity: 2, unit: "large egg", name: "large egg, fried in butter" })).toBe("2 large eggs, fried in butter");
    expect(serving_words({ quantity: 1, unit: "slice", name: "white bread" }, 0.5)).toBe("½ slice white bread");
    expect(serving_words({ quantity: 12, unit: "fl oz", name: "beer" })).toBe("12 fl oz beer");
    expect(serving_words({ quantity: 1, unit: "glass", name: "red wine" }, 2)).toBe("2 glasses red wine");
  });
});

describe("estimate_nutrient_parts", () => {
  it("shows protein, carbs and fat first and the rest after, with unknown as a dash, never zero", () => {
    const parts = estimate_nutrient_parts({
      protein_g: 6.3,
      carbs_g: 0.4,
      fat_g: 4.8,
      fiber_g: null,
      fruit_veg_servings: 0,
      sodium_mg: 71,
    });
    expect(parts.main).toBe("Protein 6 g · Carbs <1 g · Fat 5 g");
    expect(parts.more).toContain("Fiber —");
    expect(parts.more).toContain("Sodium 71 mg");
    expect(parts.more_spoken).toContain("Fiber not known");
    expect(parts.more).not.toContain("Alcohol");
  });
  it("adds alcohol for drinks, known or not", () => {
    expect(estimate_nutrient_parts({ protein_g: 1, fiber_g: 0, fruit_veg_servings: 0, alcohol_g: 14 }, true).more).toContain(
      "Alcohol 14 g",
    );
    expect(estimate_nutrient_parts({ protein_g: 0, fiber_g: 0, fruit_veg_servings: 0, alcohol_g: 0 }, true).more).toContain("Alcohol 0 g");
    expect(estimate_nutrient_parts({ protein_g: null, fiber_g: null, fruit_veg_servings: null }, true).more).toContain("Alcohol —");
  });
});
