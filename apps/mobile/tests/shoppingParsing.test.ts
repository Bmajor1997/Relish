// "peeled" went on the shopping list as its own item (1 lb, for Coconut Lime Shrimp and Rice), from "1 lb peeled,
// deveined raw shrimp", and "hake fillets" landed in Other (emulator, 2026-12-13). Preparation stays a note, never the
// name, and fish and shellfish go to Meat & seafood.
import { expect, it } from "vitest";
import { aisle_for } from "../src/planner/aisles";
import {
  add_recipe_to_list,
  shopping_display_name,
  with_fraction_glyphs,
  spoken_label,
  type ShoppingItem,
} from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

it.each([
  ["peeled, deveined raw shrimp", "raw shrimp"],
  ["shrimp, peeled and deveined", "shrimp"],
  ["shrimp, peeled", "shrimp"],
  ["onion, chopped", "onion"],
  ["carrots, peeled and diced", "carrots"],
  ["garlic cloves, minced", "garlic cloves"],
  ["cucumber, thinly sliced", "cucumber"],
  ["olive oil, divided", "olive oil"],
  ["salt, to taste", "salt"],
  ["salt to taste", "salt"],
  ["butter, at room temperature", "butter"],
  ["eggs, at room temperature", "eggs"],
  ["chopped, toasted walnuts", "walnuts"],
  ["boneless, skinless chicken thighs, cut into pieces", "boneless skinless chicken thighs"],
  ["dried oregano", "dried oregano"],
  ["sliced almonds", "sliced almonds"],
])("names %j as %j", (line, name) => expect(shopping_display_name(line)).toBe(name));

it("never puts a preparation word on the list as an item", () => {
  const recipe = {
    title: "Coconut Lime Shrimp and Rice",
    servings: 4,
    ingredients: [
      { amount: "1", unit: "lb", item: "peeled, deveined raw shrimp" },
      { amount: "2", unit: "", item: "garlic cloves, minced" },
      { amount: "1", unit: "", item: "lime, zested and juiced" },
    ],
  } as unknown as Recipe;
  let n = 0;
  const items: ShoppingItem[] = add_recipe_to_list([], recipe, { new_id: () => `i${++n}` });
  const names = items.map((i) => i.label ?? i.name);
  expect(names).toEqual(["raw shrimp", "garlic cloves", "lime"]);
  for (const word of ["peeled", "deveined", "minced", "zested"]) expect(names.join(" ")).not.toContain(word);
});

it.each([
  "hake fillets",
  "pollock",
  "haddock",
  "halibut",
  "red snapper",
  "mahi-mahi",
  "trout",
  "sardines",
  "anchovies",
  "mussels",
  "clams",
  "scallops",
  "crab",
  "lobster",
  "squid",
  "octopus",
  "1 lb raw shrimp",
])("puts %s in Meat & seafood", (name) => expect(aisle_for(name)).toBe("Meat & seafood"));

it("shows fraction characters for display and reads amounts in words", () => {
  expect(with_fraction_glyphs("1 1/2 lb")).toBe("1½ lb");
  expect(with_fraction_glyphs("3/4 tsp")).toBe("¾ tsp");
  expect(with_fraction_glyphs("2 1/3 cups")).toBe("2⅓ cups");
  expect(with_fraction_glyphs("2/3 cup")).toBe("⅔ cup");
  expect(with_fraction_glyphs("1/4 cup")).toBe("¼ cup");
  expect(with_fraction_glyphs("1/8 tsp")).toBe("⅛ tsp");
  expect(with_fraction_glyphs("1 1/2-2 lb")).toBe("1½-2 lb");
  // Fractions without a character stay as written.
  expect(with_fraction_glyphs("3/8 cup")).toBe("3/8 cup");
  const item = (quantity: number | null, unit: string, name: string, extra: string[] = [], high?: number): ShoppingItem => ({
    id: "x",
    name,
    unit,
    quantity,
    high,
    extra,
    checked: false,
    from: [],
  });
  expect(spoken_label(item(1.5, "lb", "shrimp"))).toBe("1 and a half pounds shrimp");
  expect(spoken_label(item(0.75, "tsp", "salt"))).toBe("three quarters of a teaspoon salt");
  expect(spoken_label(item(0.5, "cup", "rice"))).toBe("half a cup rice");
  expect(spoken_label(item(1, "lb", "beef"))).toBe("1 pound beef");
  expect(spoken_label(item(2, "", "lime"))).toBe("2 limes");
  expect(spoken_label(item(2, "cup", "rice", [], 4))).toBe("2 to 4 cups rice");
  expect(spoken_label(item(null, "", "salt", ["a pinch"]))).toBe("salt, a pinch");
});
