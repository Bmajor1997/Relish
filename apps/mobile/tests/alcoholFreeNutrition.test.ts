// Alcohol-free versions get their nutrition at build time (scripts/alcohol_free_versions.mjs and build_nutrition.py),
// found by the same key the app uses, and describe the drink without its alcohol.
import { describe, expect, it } from "vitest";
import raw from "../src/recipes/collection.json";
import { alcohol_free_measure, curated_version } from "../src/recipes/curatedVersions";
import { facts_key, recipe_fingerprint } from "../src/recipes/fingerprint";
import { built_facts } from "../src/recipes/nutrition";
import { parse_recipe } from "../src/recipes/parse";
import type { Recipe } from "../src/recipes/types";

const drinks = Object.entries(raw as Record<string, unknown>)
  .map(([id, value]) => [id, parse_recipe(value)] as [string, Recipe])
  .filter(([, recipe]) => recipe.cocktail?.alcoholic && recipe.cocktail.non_alcoholic_version);

describe("facts_key", () => {
  it("is the ingredient fingerprint, or the method's for a version with no ingredient list", () => {
    const lines = [{ amount: "2", unit: "oz", item: "apple juice" }];
    expect(facts_key({ servings: 1, ingredients: lines, steps: ["Stir."] })).toBe(recipe_fingerprint({ servings: 1, ingredients: lines }));
    const sentence = facts_key({ servings: 1, ingredients: [], steps: ["Stir 2 oz apple juice over ice."] });
    expect(sentence).toMatch(/^m[0-9a-f]{10}$/);
    expect(sentence).not.toBe(facts_key({ servings: 1, ingredients: [], steps: ["Stir 3 oz apple juice over ice."] }));
  });
});

describe("alcohol-free versions", () => {
  it("have built nutrition for the Moscow Mule, with fewer calories than the regular drink", () => {
    const regular = drinks.find(([id]) => id === "moscow-mule")![1];
    const af = curated_version(regular, "non-alcoholic")!;
    const with_alcohol = built_facts(regular)!.nutrition!.per_serving.calories!;
    const without = built_facts(af)!.nutrition!.per_serving.calories!;
    expect(without).toBeGreaterThan(0);
    expect(without).toBeLessThan(with_alcohol);
  });
  it("mark a version written as a sentence as minimums, with a note", () => {
    const regular = drinks.find(([id]) => id === "apple-brandy-black-tea-highball")![1];
    const af = curated_version(regular, "non-alcoholic")!;
    expect(af.ingredients).toHaveLength(0);
    expect(alcohol_free_measure(regular)).toMatchObject({ partial: true });
    const facts = built_facts(af)!.nutrition!;
    expect(facts.at_least).toContain("calories");
    expect(facts.notes.join(" ")).toMatch(/without an amount isn't counted/);
  });
  it("cover most bundled drinks, as the regular drinks are", () => {
    const versions = drinks.map(([, r]) => curated_version(r, "non-alcoholic")).filter((v): v is Recipe => v !== null);
    const covered = versions.filter((v) => built_facts(v)?.nutrition).length;
    expect(versions.length).toBeGreaterThan(250);
    expect(covered / versions.length).toBeGreaterThan(0.6);
  });
  it("never describe themselves with the regular drink's description", () => {
    for (const [, regular] of drinks) {
      const af = curated_version(regular, "non-alcoholic");
      if (af) expect(af.description.startsWith(regular.description)).toBe(false);
    }
  });
});
