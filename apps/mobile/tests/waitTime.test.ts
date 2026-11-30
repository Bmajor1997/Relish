import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import { recipe_as_text, total_time_line } from "../src/recipes/format";
import { parse_recipe } from "../src/recipes/parse";
import { recipe_minutes } from "../src/recipes/search";
import { dish_minutes } from "../src/recipes/shelves";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import type { Recipe } from "../src/recipes/types";

const base: Recipe = {
  title: "Tiramisu",
  description: "Coffee-soaked ladyfingers.",
  servings: 8,
  prep_minutes: 30,
  cook_minutes: 0,
  ingredients: [{ amount: "1", unit: "lb", item: "mascarpone" }],
  steps: ["Layer and chill."],
  allergens: ["milk"],
  cocktail: null,
  note: "",
};

describe("waiting time (marinating, chilling, soaking) counts in the total", () => {
  it("adds the wait to the total and says what it is for", () => {
    const r = { ...base, wait_minutes: 360, wait_for: "chilling" };
    expect(recipe_minutes(r)).toBe(390);
    expect(total_time_line(r)).toBe("Total 6 hr 30 min, including 6 hr chilling");
    expect(recipe_as_text(r)).toContain("Wait 6 hr (chilling)");
  });

  it("leaves recipes without a wait as they were", () => {
    expect(recipe_minutes(base)).toBe(30);
    expect(total_time_line(base)).toBe("Total 30 min");
    expect(parse_recipe(base)).not.toHaveProperty("wait_minutes");
  });

  it("checks the wait it is sent", () => {
    expect(parse_recipe({ ...base, wait_minutes: 480, wait_for: "marinating" })).toMatchObject({ wait_minutes: 480 });
    expect(() => parse_recipe({ ...base, wait_minutes: -5, wait_for: "x" })).toThrow();
    expect(() => parse_recipe({ ...base, wait_minutes: 60 })).toThrow();
  });

  it("bundled recipes carry their wait into the card time", () => {
    const data = recipes as Record<string, { prep_minutes: number; cook_minutes: number; wait_minutes?: number }>;
    expect(data.sauerbraten.wait_minutes).toBe(4320);
    const dish = COLLECTION.find((d) => d.id === "tiramisu")!;
    expect(dish_minutes(dish)).toBe(data.tiramisu.prep_minutes + data.tiramisu.cook_minutes + 360);
  });
});
