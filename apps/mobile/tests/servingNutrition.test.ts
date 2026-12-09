// Serving information and the nutrition basis: amounts scale with the servings being made, per-serving nutrition
// doesn't; unknown values stay unknown; drinks say how many they make; and each version has its own numbers.
import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import variants from "../src/recipes/collectionVariants.json";
import { built_facts, nutrient_rows, NUTRIENT_KEYS, scale_nutrients, type NutrientValues } from "../src/recipes/nutrition";
import { parse_recipe } from "../src/recipes/parse";
import { scale_amount } from "../src/recipes/scale";
import { ingredients_heading } from "../src/recipes/servingInfo";
import type { Recipe } from "../src/recipes/types";

const R = recipes as unknown as Record<string, unknown>;
const meal = (id: string) => parse_recipe(R[id]);
const values = (v: Partial<NutrientValues>): NutrientValues =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, v[k] ?? null])) as NutrientValues;

describe("the nutrition basis", () => {
  it("is per serving: a four-serving batch with 24 g of fiber shows 6 g, and doubling the batch keeps 6 g", () => {
    const per = values({ fiber_g: 24 / 4 });
    // The servings control scales the ingredients...
    expect(scale_amount("2", 8 / 4)).toBe("4");
    // ...and the build's numbers are looked up for the recipe as written, not the batch being made.
    expect(nutrient_rows(per).find((r) => r.key === "fiber_g")?.value).toBe("6 g");
    const chana = meal("chana-masala");
    const facts = built_facts(chana)!;
    expect(facts.servings).toBe(chana.servings);
    expect(facts.nutrition!.per_serving.fiber_g).toBeGreaterThan(0);
  });

  it("keeps unknown apart from zero and marks minimums", () => {
    const rows = nutrient_rows(values({ calories: 410.4, sodium_mg: 640, sugar_g: 0 }), ["sodium_mg"]);
    const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    expect(by.calories).toBe("410");
    expect(by.sodium_mg).toBe("640 mg+");
    expect(by.sugar_g).toBe("0 g");
    expect(by.fiber_g).toBe("Not known");
    const scaled = scale_nutrients(values({ protein_g: 10, fat_g: null }), 1.5);
    expect(scaled.protein_g).toBe(15);
    expect(scaled.fat_g).toBeNull();
  });

  it("gives each written version its own numbers and an edited recipe none", () => {
    const veg = (variants as Record<string, Record<string, unknown>>)["butter-chicken"]?.vegetarian;
    const regular = meal("butter-chicken");
    expect(built_facts(regular)).not.toBeNull();
    if (veg && veg !== "same") {
      const version = parse_recipe(veg);
      expect(built_facts(version)).not.toBeNull();
      expect(built_facts(version)).not.toEqual(built_facts(regular));
    }
    const more = { ...regular, servings: regular.servings * 2 };
    expect(built_facts(more)).toBeNull();
  });

  it("works drinks out the same way: most have build numbers, and a mule's fluid ounces are measured as liquid", () => {
    const drinks = Object.values(R).filter((r) => (r as Recipe).cocktail);
    const built = drinks.filter((r) => built_facts(r as Recipe)?.nutrition);
    expect(built.length / drinks.length).toBeGreaterThan(0.75);
    const mule = built_facts(meal("moscow-mule"))!.nutrition!.per_serving;
    // 2 oz vodka (about 128 calories) and 4 oz ginger beer (about 45).
    expect(mule.calories).toBeGreaterThan(150);
    expect(mule.calories).toBeLessThan(200);
  });
});

describe("the ingredients heading", () => {
  const recipe = (servings: number, alcoholic: boolean | null, ingredients = 2) =>
    ({
      servings,
      ingredients: Array.from({ length: ingredients }, () => ({ amount: "1", unit: "oz", item: "x" })),
      cocktail: alcoholic === null ? null : { alcoholic, non_alcoholic_version: null },
    }) as unknown as Recipe;

  it("says how many servings the amounts are for", () => {
    expect(ingredients_heading("meal", recipe(4, null), 2)).toBe("Ingredients for 2 servings");
    expect(ingredients_heading("meal", recipe(4, null), 1)).toBe("Ingredients for 1 serving");
  });

  it("counts drinks, keeps alcohol-free versions named, and handles pitchers and methods without amounts", () => {
    expect(ingredients_heading("cocktail", recipe(1, true), 1)).toBe("Makes 1 drink");
    expect(ingredients_heading("cocktail", recipe(1, true), 4)).toBe("Ingredients for 4 drinks");
    expect(ingredients_heading("cocktail", recipe(1, false), 2)).toBe("Ingredients for 2 drinks (alcohol-free)");
    expect(ingredients_heading("cocktail", recipe(8, true), 8)).toBe("Ingredients for 8 drinks");
    // A version written as a sentence: no amounts to scale, so it says what it makes.
    expect(ingredients_heading("cocktail", recipe(1, false, 0), 4)).toBe("Makes 1 drink (alcohol-free)");
    expect(ingredients_heading("meal", recipe(4, null, 0), 2)).toBe("Makes 4 servings");
  });
});
