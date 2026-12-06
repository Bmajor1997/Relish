// "Plant-packed" (vegetable-forward in the code): a label for meals where plants make up most of the dish by weight.
// The weights come from the catalog build (scripts/build_nutrition.py; its own checks are in
// code_checks/nutrition_test.py: raw and cooked weights, drained cans, ranges and missing amounts). Here: the checks
// the app adds, that a recipe the build didn't measure gets no label, and that Home, Explore and the recipe page agree.
import { describe, expect, it, vi } from "vitest";
import recipes from "../src/recipes/collection.json";
import variants from "../src/recipes/collectionVariants.json";
import rule from "../src/recipes/plantPackedRule.json";
import { built_facts, type BuiltFacts, recipe_fingerprint } from "../src/recipes/nutrition";
import { home_shelves, SHELVES } from "../src/recipes/shelves";
import type { Ingredient } from "../src/recipes/types";
import { is_vegetable_forward, type RuleRecipe, vegetable_forward_reason } from "../src/recipes/vegetableForward";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { card_label, opening_recipe, vegetable_forward_dishes } = await import("../src/recipes/cardLabel");
const { COLLECTION } = await import("../src/recipes/collectionPhotos");

const line = (text: string): Ingredient => {
  const [amount, unit, ...item] = text.split("|");
  return { amount, unit, item: item.join("|") };
};
const meal = (lines: string[], extra: Partial<RuleRecipe> = {}): RuleRecipe => ({
  servings: 4,
  ingredients: lines.map(line),
  steps: ["Cook everything together until tender."],
  cocktail: null,
  ...extra,
});
const LENTIL_STEW = [
  "2|tbsp|olive oil",
  "1||onion, chopped",
  "3|cloves|garlic",
  "1|cup|red lentils",
  "1|can (14 oz)|crushed tomatoes",
  "4|cups|spinach",
  "1|tsp|ground cumin",
  "||salt and pepper",
];
const measured = (plant: BuiltFacts["plant"]) => (): BuiltFacts => ({ servings: 4, plant });
const PLANTY = measured({ qualifying_g: 900, dish_g: 1200, share: 0.75, per_serving_g: 225, plants: 3 });
const BUNDLED = recipes as unknown as Record<string, RuleRecipe>;

describe("the Plant-packed rule", () => {
  it("goes by how much of the dish is plants, a serving's amount and how many kinds", () => {
    expect(vegetable_forward_reason(meal(LENTIL_STEW), "meal", PLANTY)).toEqual({
      ok: true,
      why: "75% plants by weight, 225 g a serving, 3 kinds",
    });
    const base = { qualifying_g: 900, dish_g: 1200, share: 0.75, per_serving_g: 225, plants: 3 };
    expect(is_plant_packed({ ...base, share: rule.min_share - 0.01 })).toBe(false);
    expect(is_plant_packed({ ...base, per_serving_g: rule.min_per_serving_g - 1 })).toBe(false);
    expect(is_plant_packed({ ...base, plants: rule.min_plants - 1 })).toBe(false);
    expect(is_plant_packed({ ...base, share: rule.min_share, per_serving_g: rule.min_per_serving_g, plants: rule.min_plants })).toBe(true);
  });

  it("gives no label when the build couldn't weigh the recipe, or never saw it", () => {
    expect(vegetable_forward_reason(meal(LENTIL_STEW), "meal", measured({ unknown: "no amount: chicken" }))).toEqual({
      ok: false,
      why: "can't measure: no amount: chicken",
    });
    expect(vegetable_forward_reason(meal(LENTIL_STEW), "meal", () => null).why).toBe("not measured");
    // The real lookup: a made-up recipe isn't in the build.
    expect(vegetable_forward_reason(meal(LENTIL_STEW)).why).toBe("not measured");
  });

  it("an edited copy never keeps the badge or numbers worked out for the original", () => {
    const original = BUNDLED["chana-masala"];
    expect(is_vegetable_forward(original)).toBe(true);
    const edited = { ...original, ingredients: original.ingredients.map((i, n) => (n === 0 ? { ...i, amount: `${i.amount}0` } : i)) };
    expect(built_facts(edited)).toBeNull();
    expect(vegetable_forward_reason(edited).why).toBe("not measured");
    expect(built_facts({ ...original, servings: original.servings + 2 })).toBeNull();
  });

  it("keeps the frying, processed-meat, sweetener and rich-ingredient checks", () => {
    const fried = meal(LENTIL_STEW, { steps: ["Heat the oil to 350°F and fry the fritters."] });
    expect(vegetable_forward_reason(fried, "meal", PLANTY).why).toBe("deep-fried");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "4|slices|bacon, chopped"]), "meal", PLANTY).why).toBe("processed meat");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "1/2|cup|honey"]), "meal", PLANTY).why).toBe("sweet");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "1|cup|heavy cream"]), "meal", PLANTY).why).toBe("rich");
    expect(is_vegetable_forward_with(meal([...LENTIL_STEW, "2||vegan sausages, sliced"]))).toBe(true);
    expect(is_vegetable_forward_with(meal([...LENTIL_STEW, "1|tbsp|honey", "2|tbsp|butter"]))).toBe(true);
    for (const ingredient of ["200|g|sugar", "some||honey", "4|pieces|cheese", "|to taste|molasses"]) {
      expect(is_vegetable_forward_with(meal([...LENTIL_STEW, ingredient])), ingredient).toBe(false);
    }
  });

  it("never labels a drink, even one full of fruit", () => {
    const fruity = meal(["1|cup|strawberries", "1|cup|pineapple", "1||banana", "1|cup|mango"], {
      cocktail: { non_alcoholic_version: null },
    });
    expect(vegetable_forward_reason(fruity, "meal", PLANTY)).toEqual({ ok: false, why: "drink" });
    expect(vegetable_forward_reason(meal(LENTIL_STEW), "cocktail", PLANTY)).toEqual({ ok: false, why: "drink" });
    const drinks = Object.entries(BUNDLED).filter(([, r]) => r.cocktail);
    expect(drinks.length).toBeGreaterThan(300);
    expect(drinks.filter(([, r]) => is_vegetable_forward(r))).toEqual([]);
  });

  it("shows nothing when there is too little to go on, and never fails on missing fields", () => {
    expect(vegetable_forward_reason(meal(["1|cup|lentils", "2|cups|kale"]), "meal", PLANTY).why).toBe("too little to go on");
    const empty = { servings: 0, ingredients: [], steps: [], cocktail: null } as RuleRecipe;
    expect(is_vegetable_forward(empty)).toBe(false);
    const odd = meal(["a few||carrots", "||tomatoes", "1-2|cups|chickpeas", "some|cup|kale"], { servings: 0 });
    expect(() => is_vegetable_forward(odd)).not.toThrow();
    const no_steps = { ...meal(LENTIL_STEW), steps: undefined } as unknown as RuleRecipe;
    expect(vegetable_forward_reason(no_steps, "meal", PLANTY).ok).toBe(true);
  });

  it("finds a recipe by the same fingerprint the build writes", () => {
    // code_checks/nutrition_test.py checks the Python side gives the same value.
    expect(recipe_fingerprint({ servings: 2, ingredients: [line("1|cup|red lentils"), line("2||tomatoes, ½ diced")] })).toBe("69cce8ae02");
  });
});

function is_plant_packed(plant: BuiltFacts["plant"]): boolean {
  return vegetable_forward_reason(meal(LENTIL_STEW), "meal", measured(plant)).ok;
}
function is_vegetable_forward_with(recipe: RuleRecipe): boolean {
  return vegetable_forward_reason(recipe, "meal", PLANTY).ok;
}

describe("in the bundled collection", () => {
  const meals = Object.entries(BUNDLED).filter(([, r]) => !r.cocktail);
  const labelled = meals.filter(([, r]) => is_vegetable_forward(r)).map(([id]) => id);

  it("labels a careful minority of meals, including clear plant dishes and none of the fried or cured ones", () => {
    expect(labelled.length).toBeGreaterThan(40);
    expect(labelled.length).toBeLessThan(meals.length / 4);
    for (const id of ["chana-masala", "ratatouille", "misir-wat-red-lentils", "tuscan-ribollita", "mushroom-barley-soup"])
      expect(labelled, id).toContain(id);
    for (const id of ["fish-and-chips", "pepperoni-pizza", "carbonara", "spaghetti-carbonara", "lasagna", "cheeseburger", "pad-thai"])
      expect(labelled, id).not.toContain(id);
  });

  it("measures each diet version on its own ingredients", () => {
    let versions = 0;
    for (const [id, diets] of Object.entries(variants as Record<string, Record<string, unknown>>)) {
      for (const version of Object.values(diets)) {
        if (version === "same") continue;
        const v = version as RuleRecipe;
        if (recipe_fingerprint(v) === recipe_fingerprint(BUNDLED[id])) continue;
        versions += 1;
        const facts = built_facts(v);
        if (!BUNDLED[id].cocktail) expect(facts, id).not.toBeNull();
        if (facts && built_facts(BUNDLED[id])) expect(facts).not.toBe(built_facts(BUNDLED[id]));
      }
    }
    expect(versions).toBeGreaterThan(50);
  });

  it("Home rows, Explore's See all and every card agree with the recipe each card opens", () => {
    for (const diet of [null, "vegetarian", "vegan"] as const) {
      const row = vegetable_forward_dishes(diet).map((d) => d.id);
      for (const dish of COLLECTION) {
        const opened = opening_recipe(dish, diet);
        const on_page = !!opened && is_vegetable_forward(opened.recipe, dish.kind);
        expect(card_label(dish, diet) !== null, `${dish.id} ${diet}`).toBe(on_page);
        expect(row.includes(dish.id), `${dish.id} ${diet}`).toBe(on_page);
      }
    }
    expect(SHELVES["vegetable-forward"].dishes.map((d) => d.id)).toEqual(vegetable_forward_dishes(null).map((d) => d.id));
  });

  it("fills a Home row of only labelled meals, with a note saying it isn't a nutrition rating", () => {
    const shelf = SHELVES["vegetable-forward"];
    expect(shelf.title).toBe("Plant-packed meals");
    expect(shelf.note).toMatch(/Not a nutrition rating/);
    expect(shelf.dishes.every((d) => d.kind === "meal" && is_vegetable_forward(BUNDLED[d.id]))).toBe(true);
    expect(shelf.dishes.length).toBeGreaterThan(30);
    for (const mix of ["both", "meals", "cocktails"] as const) {
      const row = home_shelves(20000, 10, mix).find((s) => s.id === "vegetable-forward");
      expect(row?.note, mix).toBe(shelf.note);
      expect(row?.dishes.length, mix).toBe(10);
    }
    expect(`${shelf.title} ${shelf.note}`).not.toMatch(/\bhealthy\b|\bhealthier\b|calorie|low-fat|diet\b/i);
  });
});
