// The pantry, recipes from what it holds, and the shopping list's pantry-aware adding and editing.
import { describe, expect, it } from "vitest";
import { always_on_hand, ingredient_key, match_ingredient } from "../src/planner/ingredientNames";
import { create_pantry, pantry_keys } from "../src/planner/pantryInventory";
import { best_matches, coverage_text, match_recipe } from "../src/planner/pantryMatch";
import { create_shopping_list, shopping_label } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `p${++n}`;
const recipe = (title: string, items: string[], extra: Partial<Recipe> = {}): Recipe => ({
  title,
  description: "",
  servings: 2,
  prep_minutes: 5,
  cook_minutes: 5,
  ingredients: items.map((item) => ({ amount: "1", unit: "", item })),
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
  ...extra,
});

describe("ingredient names", () => {
  it("compares the ingredient itself, not how it's cut, sized or counted", () => {
    expect(ingredient_key("2 Large Eggs, beaten")).toBe("egg");
    expect(ingredient_key("Scallions (thinly sliced)")).toBe("green onion");
    expect(ingredient_key("ripe tomatoes, chopped")).toBe("tomato");
    expect(ingredient_key("fresh lime juice")).toBe("fresh lime juice");
    expect(ingredient_key("asparagus")).toBe("asparagus");
    expect(ingredient_key("kosher salt")).toBe("salt");
  });

  it("calls a match certain only when the names mean the same thing", () => {
    const have = pantry_keys([
      { id: "1", name: "Eggs", quantity: "6", unit: "", updated_at: "" },
      { id: "2", name: "chicken", quantity: "", unit: "", updated_at: "" },
      { id: "3", name: "cheddar cheese", quantity: "", unit: "", updated_at: "" },
    ]);
    expect(match_ingredient("2 large eggs", have)).toEqual({ strength: "have", with: "Eggs" });
    expect(match_ingredient("boneless chicken thighs", have)).toEqual({ strength: "maybe", with: "chicken" });
    expect(match_ingredient("cheese", have)).toEqual({ strength: "maybe", with: "cheddar cheese" });
    expect(match_ingredient("eggplant", have).strength).toBe("missing");
    expect(match_ingredient("chickpeas", have).strength).toBe("missing");
    expect(always_on_hand("crushed ice")).toBe(true);
  });
});

describe("pantry", () => {
  it("adds, updates and removes, with an optional amount and unit, per account", async () => {
    const storage = memory();
    const pantry = create_pantry(storage, "alice", { new_id: ids });
    await pantry.add({ name: "  rice ", quantity: "2", unit: "cups" });
    const { items } = await pantry.add({ name: "Butter" });
    expect(items.map((i) => [i.name, i.quantity, i.unit])).toEqual([
      ["Butter", "", ""],
      ["rice", "2", "cups"],
    ]);
    const changed = await pantry.update(items[0].id, { name: "unsalted butter", quantity: "1", unit: "stick" });
    expect(changed.find((i) => i.name === "unsalted butter")!.quantity).toBe("1");
    expect((await pantry.remove(items[1].id)).map((i) => i.name)).toEqual(["unsalted butter"]);
    expect(await create_pantry(storage, "bob").list()).toEqual([]);
    await expect(pantry.add({ name: "   " })).rejects.toThrow();
  });

  it("doesn't list the same ingredient twice: adding it again updates it, and renaming onto another is refused", async () => {
    const pantry = create_pantry(memory(), "alice", { new_id: ids });
    await pantry.add({ name: "eggs", quantity: "6" });
    const again = await pantry.add({ name: "Large Egg", quantity: "12" });
    expect(again.duplicate?.name).toBe("eggs");
    expect(again.items).toHaveLength(1);
    expect(again.items[0].quantity).toBe("12");
    const kept = await pantry.add({ name: "egg" });
    expect(kept.items[0].quantity).toBe("12");
    const { items } = await pantry.add({ name: "milk" });
    await expect(pantry.update(items.find((i) => i.name === "milk")!.id, { name: "eggs", quantity: "", unit: "" })).rejects.toThrow(
      /already/,
    );
    const many = await pantry.add_many(["eggs", "spinach", "Spinach", "  "]);
    expect(many.added).toBe(1);
  });
});

describe("recipes from the pantry", () => {
  const have = pantry_keys([
    { id: "1", name: "eggs", quantity: "", unit: "", updated_at: "" },
    { id: "2", name: "spinach", quantity: "", unit: "", updated_at: "" },
    { id: "3", name: "cheese", quantity: "", unit: "", updated_at: "" },
    { id: "4", name: "gin", quantity: "", unit: "", updated_at: "" },
  ]);
  const frittata = recipe("Spinach Frittata", ["6 large eggs", "baby spinach", "grated parmesan cheese", "olive oil"]);
  const gimlet = recipe("Gimlet", ["gin", "fresh lime juice", "simple syrup", "ice"], {
    cocktail: { glass: "coupe", garnish: "lime", alcoholic: true, non_alcoholic_version: null },
  });
  const salad = recipe("Tuna Salad", ["tuna", "mayonnaise", "celery"]);

  it("splits what's on hand, what to check and what's missing, and leaves out water and ice", () => {
    const m = match_recipe({ kind: "meal", recipe: frittata }, have);
    expect(m.have.map((x) => x.ingredient.item)).toEqual(["6 large eggs", "baby spinach"]);
    expect(m.maybe.map((x) => [x.ingredient.item, x.with])).toEqual([["grated parmesan cheese", "cheese"]]);
    expect(m.missing.map((x) => x.ingredient.item)).toEqual(["olive oil"]);
    expect(coverage_text(m)).toBe("Have 2 of 4, 1 to check");
    expect(match_recipe({ kind: "cocktail", recipe: gimlet }, have).missing.map((x) => x.ingredient.item)).toEqual([
      "fresh lime juice",
      "simple syrup",
    ]);
  });

  it("ranks by fewest missing, needs something certainly on hand, filters meals or drinks, and lists a recipe once", () => {
    const candidates = [
      { kind: "meal" as const, recipe: frittata, saved_id: "s1" },
      { kind: "meal" as const, recipe: frittata, bundled_id: "frittata" },
      { kind: "cocktail" as const, recipe: gimlet },
      { kind: "meal" as const, recipe: salad },
    ];
    const all = best_matches(candidates, have);
    expect(all.map((m) => m.recipe.title)).toEqual(["Spinach Frittata", "Gimlet"]);
    expect(all[0].saved_id).toBe("s1");
    expect(best_matches(candidates, have, { kind: "cocktail" }).map((m) => m.recipe.title)).toEqual(["Gimlet"]);
    expect(best_matches(candidates, new Map())).toEqual([]);
  });
});

describe("shopping list with the pantry", () => {
  it("leaves out what the pantry certainly has and says which, but keeps possible matches on the list", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const have = pantry_keys([
      { id: "1", name: "eggs", quantity: "", unit: "", updated_at: "" },
      { id: "2", name: "cheese", quantity: "", unit: "", updated_at: "" },
    ]);
    const { items, skipped } = await list.add_recipes([{ recipe: recipe("Omelette", ["2 eggs", "cheddar cheese", "chives", "water"]) }], {
      skip: (item) => match_ingredient(item, have).strength === "have",
    });
    expect(skipped).toEqual(["2 eggs"]);
    expect(items.map(shopping_label)).toEqual(["1 cheddar cheese", "1 chives"]);
  });

  it("adds just a recipe's missing ingredients, edits an item, and doesn't repeat a typed item", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    await list.add_ingredients([{ amount: "1/2", unit: "cup", item: "simple syrup" }], "Gimlet");
    await list.add_item("Paper towels");
    const twice = await list.add_item("paper towels");
    expect(twice.map(shopping_label)).toEqual(["1/2 cup simple syrup", "Paper towels"]);
    expect(twice[0].from).toEqual(["Gimlet"]);
    const edited = await list.update(twice[0].id, { name: "rich simple syrup", amount: "3/4", unit: "cups" });
    expect(shopping_label(edited[0])).toBe("3/4 cup rich simple syrup");
    const vague = await list.update(twice[1].id, { name: "paper towels", amount: "a big pack", unit: "" });
    expect(shopping_label(vague[1])).toBe("paper towels (a big pack)");
    await expect(list.update(twice[1].id, { name: " ", amount: "", unit: "" })).rejects.toThrow();
  });
});

it("counts lime juice as on hand whether or not either side says fresh", () => {
  const pantry = pantry_keys([{ name: "Lime juice" }, { name: "Fresh orange juice" }]);
  expect(match_ingredient("fresh lime juice", pantry).strength).toBe("have");
  expect(match_ingredient("orange juice", pantry).strength).toBe("have");
  // Dried basil still isn't fresh basil.
  expect(match_ingredient("fresh basil", pantry_keys([{ name: "Dried basil" }])).strength).not.toBe("have");
});
