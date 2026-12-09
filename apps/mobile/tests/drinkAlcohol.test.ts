// Every library drink that has alcohol is counted as having it: no alcoholic recipe reads "Alcohol-free", and each
// names a strength for at least one of its ingredients (2026-12-09 review: Pimm's Cup, Fuzzy Navel and Cynar Julep).
import { describe, expect, it } from "vitest";
import raw from "../src/recipes/collection.json";
import lighter from "../src/recipes/collectionLighter.json";
import { standard_drinks, standard_drinks_text, typical_abv } from "../src/health/drinks";
import type { Recipe } from "../src/recipes/types";

const drinks = [raw, lighter].flatMap((source) =>
  Object.entries(source as unknown as Record<string, Recipe | null>).filter(
    (entry): entry is [string, Recipe] => !!entry[1]?.cocktail && entry[1].cocktail.alcoholic !== false,
  ),
);

describe("alcohol in library drinks", () => {
  it("is recognised in every alcoholic drink, regular and lighter", () => {
    expect(drinks.length).toBeGreaterThan(100);
    const missed = drinks.filter(([, r]) => !r.ingredients.some((i) => typical_abv(i.item) > 0)).map(([id]) => id);
    expect(missed).toEqual([]);
    for (const [id, r] of drinks) expect(standard_drinks_text(standard_drinks(r)), id).not.toBe("Alcohol-free");
  });
  it("counts the drinks the review found", () => {
    for (const id of ["pimms-cup", "fuzzy-navel", "cynar-julep", "shochu-lemon-highball"]) {
      const d = standard_drinks((raw as unknown as Record<string, Recipe>)[id]);
      expect(d.alcohol_free, id).toBe(false);
      expect(d.alcohol_free === false && d.value !== null && d.value > 0, id).toBe(true);
    }
    expect(typical_abv("elderflower liqueur or syrup")).toBe(0.2);
    expect(typical_abv("elderflower syrup")).toBe(0);
  });
  it("never calls an alcoholic recipe alcohol-free, even with an unknown spirit", () => {
    const mystery: Pick<Recipe, "servings" | "ingredients" | "cocktail"> = {
      servings: 1,
      ingredients: [{ amount: "2", unit: "oz", item: "house aperitivo" }],
      cocktail: { glass: "rocks", garnish: "", alcoholic: true, non_alcoholic_version: "" },
    };
    expect(standard_drinks_text(standard_drinks(mystery))).toBe("Contains alcohol");
    expect(standard_drinks_text(standard_drinks({ ...mystery, cocktail: { ...mystery.cocktail!, alcoholic: false } }))).toBe(
      "Alcohol-free",
    );
  });
});

it("matches yellow Chartreuse before the generic strength and rounds Naked and Famous correctly", () => {
  expect(typical_abv("yellow Chartreuse")).toBe(0.4);
  expect(typical_abv("green Chartreuse")).toBe(0.55);
  expect(typical_abv("Chartreuse")).toBe(0.55);
  const drink = (raw as unknown as Record<string, Recipe>)["naked-and-famous"];
  expect(standard_drinks_text(standard_drinks(drink))).toBe("1 standard drink");
});
