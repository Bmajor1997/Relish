// The defects found in the 2026-12-31 audit of Relish, each reproduced here the way a person met it.
import { describe, expect, it } from "vitest";
import { clear_account_device_data } from "../src/auth/deleteAccount";
import { portion_choices, type CalorieEstimate } from "../src/log/estimate";
import { create_ratings, ratings_storage_name } from "../src/recipes/ratings";
import type { Recipe } from "../src/recipes/types";
import { review_storage_name } from "../src/review/storeReview";
import { EMPTY_FORM, parse_ingredient_line, recipe_from_form } from "../src/saved/ownRecipe";
import { create_saved_recipes } from "../src/saved/savedRecipes";

function memory() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
}

const estimate = (name: string, quantity: number, unit: string, grams_or_ml: number, kind: "food" | "drink" = "food"): CalorieEstimate => ({
  items: [{ kind, name, quantity, unit, grams_or_ml, calories: 200, confidence: "high" }],
  total_calories: 200,
  understood_as: name,
});
const labels = (...args: Parameters<typeof estimate>) => portion_choices(estimate(...args)).map((c) => c.label);

describe("portion choices", () => {
  const foods = [
    ["steak", 8, "oz", 227, ["½ portion", "1 portion", "2 portions"]], // was cups of tea
    ["steamed rice", 1, "bowl", 200, ["½ bowl", "1 bowl", "2 bowls"]],
    ["candy bar", 1, "bar", 50, ["½ bar", "1 bar", "2 bars"]], // was "0.14 can"
    ["pecan pie", 1, "slice", 120, ["½ slice", "1 slice", "2 slices"]],
    ["glass noodles", 1, "bowl", 200, ["½ bowl", "1 bowl", "2 bowls"]],
    ["beer-battered fish", 1, "fillet", 150, ["½ fillet", "1 fillet", "2 fillets"]],
    ["rice", 1, "cup", 158, ["½ cup", "1 cup", "2 cups"]],
  ] as const;
  it("counts a food in its own unit, never by letters inside its name", () => {
    for (const [name, quantity, unit, grams, expected] of foods) expect(labels(name, quantity, unit, grams), name).toEqual(expected);
  });

  it("still offers a drink's usual container", () => {
    expect(labels("beer", 12, "fl oz", 355, "drink")).toEqual(["½ can", "1 can", "2 cans"]);
    expect(labels("orange juice", 8, "fl oz", 240, "drink")).toEqual(["½ glass", "1 glass", "2 glasses"]);
    expect(labels("green tea", 8, "fl oz", 240, "drink")).toEqual(["½ cup", "1 cup", "2 cups"]);
  });
});

describe("a typed recipe keeps its amounts", () => {
  it("reads a unit typed straight after its number, so it scales", () => {
    expect(parse_ingredient_line("200g flour")).toEqual({ amount: "200", unit: "g", item: "flour" });
    expect(parse_ingredient_line("1/2cup sugar")).toEqual({ amount: "1/2", unit: "cup", item: "sugar" });
    expect(parse_ingredient_line("1 1/2lb beef")).toEqual({ amount: "1 1/2", unit: "lb", item: "beef" });
    expect(parse_ingredient_line("2 large eggs")).toEqual({ amount: "2", unit: "", item: "large eggs" });
    expect(parse_ingredient_line("7up").item).toBe("7up");
  });

  it("never cuts a decimal amount that starts a step", () => {
    const recipe = recipe_from_form({
      ...EMPTY_FORM,
      title: "Soup",
      ingredients: "stock",
      steps: "2.5 cups of stock go in first\n2. Simmer",
    });
    expect(recipe.steps).toEqual(["2.5 cups of stock go in first", "Simmer"]); // was "5 cups of stock"
  });
});

const recipe = (title: string): Recipe => ({
  title,
  description: "",
  servings: 2,
  prep_minutes: 5,
  cook_minutes: 5,
  ingredients: [{ amount: "1", unit: "cup", item: "rice" }],
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
});

it("saving a recipe again with other capitals keeps one copy, so removing it can't take a second one with it", async () => {
  const saved = create_saved_recipes(memory(), "alice");
  await saved.save("meal", recipe("Pad thai"));
  await saved.save("meal", recipe("Pad Thai"));
  expect((await saved.list()).map((s) => s.recipe.title)).toEqual(["Pad Thai"]);
});

describe("ratings when the phone's storage fails for a moment", () => {
  it("keeps the earlier ratings instead of saving over them", async () => {
    const storage = memory();
    const ratings = create_ratings(storage, "alice", async () => undefined);
    await ratings.save("meal", "Pho", { stars: 5, made: true, tags: [], note: "" });
    const before = storage.data.get(ratings_storage_name("alice"));
    const read = storage.getItem;
    storage.getItem = async () => {
      throw new Error("storage busy");
    };
    await expect(ratings.save("meal", "Ramen", { stars: 3, made: true, tags: [], note: "" })).rejects.toThrow("storage busy");
    // Reading and sending stay quiet: the screen shows no rating yet, and sending waits for the next time.
    expect(await ratings.get("meal", "Pho")).toBeNull();
    await expect(ratings.send_pending()).resolves.toBeUndefined();
    storage.getItem = read;
    expect(storage.data.get(ratings_storage_name("alice"))).toBe(before);
    expect((await ratings.get("meal", "Pho"))?.stars).toBe(5);
  });
});

it("deleting an account also removes its store-review record from the phone", async () => {
  const storage = memory();
  storage.data.set(review_storage_name("alice"), "{}");
  storage.data.set(review_storage_name("bob"), "{}");
  await clear_account_device_data(storage, "alice", () => undefined);
  expect([...storage.data.keys()]).toEqual([review_storage_name("bob")]);
});
