// "Plant-packed" (vegetable-forward in the code): a careful, ingredient-based label for meals built mostly around plants. It never comes from a
// name, photo or cuisine, never goes on a drink (fruit or not), never invents nutrition numbers, and is the same rule
// for every version of a recipe.
import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import variants from "../src/recipes/collectionVariants.json";
import { home_shelves, SHELVES } from "../src/recipes/shelves";
import type { Ingredient } from "../src/recipes/types";
import { is_vegetable_forward, type RuleRecipe, vegetable_forward_reason } from "../src/recipes/vegetableForward";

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
  "|  |salt and pepper",
];
const BUNDLED = recipes as unknown as Record<string, RuleRecipe>;

describe("the vegetable-forward rule", () => {
  it("excludes serving extras before removing commas or parentheses", () => {
    for (const item of ["tomato salad, to serve", "tomato salad (to serve)", "tomatoes, for serving", "tomatoes (optional garnish)"]) {
      const recipe = meal(["1|lb|chicken", "1|cup|rice", "1|cup|spinach", `1|cup|${item}`]);
      expect(is_vegetable_forward(recipe), item).toBe(false);
    }
    expect(is_vegetable_forward(BUNDLED["uzbek-plov"])).toBe(false);
  });

  it("does not count fruit vinegar as whole fruit", () => {
    for (const item of ["apple cider vinegar", "pomegranate vinegar", "raspberry vinegar"]) {
      const recipe = meal(["1|cup|cabbage", "1|cup|noodles", "1||onion", `2|tbsp|${item}`]);
      expect(is_vegetable_forward(recipe), item).toBe(false);
    }
    expect(is_vegetable_forward(BUNDLED["coleslaw"])).toBe(false);
  });

  it("does not count fruit concentrates or sweeteners as whole fruit", () => {
    for (const item of ["pomegranate molasses", "apple concentrate", "concentrated apple puree", "strawberry syrup", "mango nectar"]) {
      const recipe = meal(["1|lb|chicken", "1|cup|walnuts", `1|tbsp|${item}`, "1|tbsp|pomegranate seeds"]);
      expect(is_vegetable_forward(recipe), item).toBe(false);
    }
    expect(is_vegetable_forward(BUNDLED["persian-fesenjan"])).toBe(false);
  });

  it("withholds the label when a sweetener or rich ingredient has an unknown quantity", () => {
    for (const ingredient of ["200|g|sugar", "some||honey", "4|pieces|cheese", "|to taste|molasses"]) {
      expect(is_vegetable_forward(meal([...LENTIL_STEW, ingredient])), ingredient).toBe(false);
    }
  });

  it("counts vegetables, beans and whole grains, not seasonings, oil, onion or garlic", () => {
    expect(vegetable_forward_reason(meal(LENTIL_STEW))).toEqual({ ok: true, why: "3 of 3 main ingredients are plants" });
  });

  it("needs plants to be at least half of the main ingredients", () => {
    const meaty = meal(["1|lb|ground beef", "1|lb|pasta", "1||onion", "1|can|tomatoes", "1|cup|grated parmesan"].map((l) => l));
    expect(is_vegetable_forward(meaty)).toBe(false);
    // Onion, carrot and celery are the base of a sauce, not the meal: Bolognese doesn't qualify on them.
    expect(is_vegetable_forward(BUNDLED["spaghetti-bolognese"])).toBe(false);
  });

  it("never labels a drink, even one full of fruit", () => {
    const fruity = meal(["1|cup|strawberries", "1|cup|pineapple", "1||banana", "1|cup|mango"], {
      cocktail: { non_alcoholic_version: null },
    });
    expect(vegetable_forward_reason(fruity)).toEqual({ ok: false, why: "drink" });
    expect(is_vegetable_forward(meal(LENTIL_STEW), "cocktail")).toBe(false);
    const drinks = Object.entries(BUNDLED).filter(([, r]) => r.cocktail);
    expect(drinks.length).toBeGreaterThan(300);
    expect(drinks.filter(([, r]) => is_vegetable_forward(r))).toEqual([]);
  });

  it("leaves out deep-fried dishes, processed meat, and a lot of sugar, butter, cream or cheese", () => {
    const fried = meal(LENTIL_STEW, { steps: ["Heat the oil to 350°F and fry the fritters."] });
    expect(vegetable_forward_reason(fried).why).toBe("deep-fried");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "4|slices|bacon, chopped"])).why).toBe("processed meat");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "1/2|cup|honey"])).why).toBe("sweet");
    expect(vegetable_forward_reason(meal([...LENTIL_STEW, "1|cup|heavy cream"])).why).toBe("rich");
    // A ham-free plant sausage isn't processed meat.
    expect(is_vegetable_forward(meal([...LENTIL_STEW, "2||vegan sausages, sliced"]))).toBe(true);
    // A little honey or butter is fine: under 2 tablespoons a serving.
    expect(is_vegetable_forward(meal([...LENTIL_STEW, "1|tbsp|honey", "2|tbsp|butter"]))).toBe(true);
  });

  it("goes by the ingredients, never the name: a salad-sounding title with a meaty list doesn't qualify", () => {
    const named = meal(["1|lb|chicken thighs", "1|cup|croutons", "1|cup|parmesan", "1|head|romaine lettuce"]);
    expect(is_vegetable_forward(named)).toBe(false);
  });

  it("shows nothing when there is too little to go on, and never fails on missing fields", () => {
    expect(vegetable_forward_reason(meal(["1|cup|lentils", "2|cups|kale"])).why).toBe("too little to go on");
    const empty = { servings: 0, ingredients: [], steps: [], cocktail: null } as RuleRecipe;
    expect(is_vegetable_forward(empty)).toBe(false);
    const odd = meal(["a few||carrots", "||tomatoes", "1-2|cups|chickpeas", "some|cup|kale"], { servings: 0 });
    expect(() => is_vegetable_forward(odd)).not.toThrow();
    const no_steps = { ...meal(LENTIL_STEW), steps: undefined } as unknown as RuleRecipe;
    expect(is_vegetable_forward(no_steps)).toBe(true);
  });
});

describe("in the bundled collection", () => {
  const meals = Object.entries(BUNDLED).filter(([, r]) => !r.cocktail);
  const labelled = meals.filter(([, r]) => is_vegetable_forward(r)).map(([id]) => id);

  it("labels a careful minority of meals, including clear plant dishes and none of the fried or cured ones", () => {
    expect(labelled.length).toBeGreaterThan(40);
    expect(labelled.length).toBeLessThan(meals.length / 4);
    for (const id of ["chana-masala", "ratatouille", "tabbouleh", "sweet-potato-kale-black-bean-chili", "mushroom-barley-soup"])
      expect(labelled, id).toContain(id);
    for (const id of ["fish-and-chips", "pepperoni-pizza", "carbonara", "spaghetti-carbonara", "lasagna", "cheeseburger", "pad-thai"])
      expect(labelled, id).not.toContain(id);
  });

  it("is the same rule for diet versions: no vegetarian or vegan version loses the label its regular recipe has", () => {
    const lost: string[] = [];
    for (const [id, diets] of Object.entries(variants as Record<string, Record<string, unknown>>)) {
      if (!is_vegetable_forward(BUNDLED[id])) continue;
      for (const [diet, version] of Object.entries(diets)) {
        if (version === "same") continue;
        if (!is_vegetable_forward({ ...(version as RuleRecipe), cocktail: BUNDLED[id].cocktail })) lost.push(`${id} (${diet})`);
      }
    }
    expect(lost).toEqual([]);
  });

  it("fills a Home row of only labelled meals, with a note saying it isn't a nutrition rating", () => {
    const shelf = SHELVES["vegetable-forward"];
    expect(shelf.title).toBe("Plant-packed meals");
    expect(shelf.note).toMatch(/Not a nutrition rating/);
    expect(shelf.dishes.length).toBe(labelled.filter((id) => shelf.dishes.some((d) => d.id === id)).length);
    expect(shelf.dishes.every((d) => d.kind === "meal" && is_vegetable_forward(BUNDLED[d.id]))).toBe(true);
    expect(shelf.dishes.length).toBeGreaterThan(30);
    for (const mix of ["both", "meals", "cocktails"] as const) {
      const row = home_shelves(20000, 10, mix).find((s) => s.id === "vegetable-forward");
      expect(row?.note, mix).toBe(shelf.note);
      expect(row?.dishes.length, mix).toBe(10);
    }
    // No health words that overclaim.
    expect(`${shelf.title} ${shelf.note}`).not.toMatch(/\bhealthy\b|\bhealthier\b|calorie|low-fat|diet\b/i);
  });
});
