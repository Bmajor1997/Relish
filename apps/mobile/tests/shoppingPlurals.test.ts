// Counted items on the shopping list read naturally: "5 limes", "4 jalapeños", "4 Roma tomatoes" (found on the
// emulator, 2026-11-30, as "5 lime", "4 jalapeño", "4 roma tomato"). Matching still ignores capitals.
import { describe, expect, it } from "vitest";
import { add_recipe_to_list, plural_name, shopping_label, type ShoppingItem } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

let n = 0;
const new_id = () => `id-${++n}`;
const recipe = (title: string, servings: number, ingredients: [string, string, string][]): Recipe =>
  ({
    title,
    servings,
    ingredients: ingredients.map(([amount, unit, item]) => ({ amount, unit, item })),
    steps: [],
    allergens: [],
  }) as unknown as Recipe;
const labels = (items: ShoppingItem[]) => items.map(shopping_label);

const GUACAMOLE = recipe("Guacamole and Chips", 4, [
  ["3", "", "ripe avocados"],
  ["1", "", "lime, juiced"],
  ["1", "", "jalapeño, seeded and minced"],
  ["1", "", "Roma tomato, diced"],
  ["1/2", "tsp", "salt"],
  ["", "", "tortilla chips"],
]);

describe("counted items on the shopping list", () => {
  it("makes a count of more than one plural and keeps the recipe's capitals", () => {
    const items = add_recipe_to_list([], GUACAMOLE, { servings: 16, new_id });
    expect(labels(items)).toEqual(["12 ripe avocados", "4 limes", "4 jalapeños", "4 Roma tomatoes", "2 tsp salt", "tortilla chips"]);
  });

  it("leaves one of something singular", () => {
    expect(labels(add_recipe_to_list([], GUACAMOLE, { servings: 4, new_id }))).toContain("1 lime");
  });

  it("makes each part of a two-part garnish plural", () => {
    const garnish = recipe("Margarita", 1, [["1", "", "lime wedge and lime wheel, for garnish"]]);
    expect(labels(add_recipe_to_list([], garnish, { servings: 2, new_id }))).toEqual(["2 lime wedges and lime wheels"]);
  });

  it("still combines the same ingredient written with different capitals", () => {
    const salsa = recipe("Salsa", 4, [["2", "", "roma tomatoes"]]);
    const one = add_recipe_to_list([], GUACAMOLE, { servings: 4, new_id });
    const both = add_recipe_to_list(one, recipe("Pico", 4, [["1", "", "roma tomato"]]), { new_id });
    expect(labels(both)).toContain("2 Roma tomatoes");
    expect(both.filter((i) => i.name === "roma tomato")).toHaveLength(1);
    // A differently written plural name stays its own line, as before.
    expect(labels(add_recipe_to_list(both, salsa, { new_id }))).toContain("2 roma tomatoes");
  });

  it("never pluralizes amounts by weight or volume, words already plural, or unknown amounts", () => {
    expect(plural_name("salt and pepper")).toBe("salt and pepper");
    expect(plural_name("taco shells or corn tortillas")).toBe("taco shells or corn tortillas");
    expect(plural_name("bay leaf")).toBe("bay leaves");
    expect(plural_name("peach")).toBe("peaches");
    expect(plural_name("cherry")).toBe("cherries");
    const loose = recipe("Stew", 4, [["a handful", "", "parsley"]]);
    expect(labels(add_recipe_to_list([], loose, { servings: 8, new_id }))).toEqual(["parsley (a handful)"]);
  });
});
