import { expect, it } from "vitest";
import { pantry_groups, type RecipeMatch } from "../src/planner/pantryMatch";

const match = (missing: string[], maybe: string[] = []): RecipeMatch => ({
  key: missing.join(),
  kind: "meal",
  recipe: { title: "Test" } as RecipeMatch["recipe"],
  have: [{ ingredient: { amount: "1", unit: "cup", item: "rice" }, strength: "have" }],
  missing: missing.map((item) => ({ ingredient: { amount: "", unit: "", item }, strength: "missing" })),
  maybe: maybe.map((item) => ({ ingredient: { amount: "", unit: "", item }, strength: "maybe", with: "similar" })),
});
it("separates 0–1 needed from 2–3, and never calls 4+ ready", () => {
  const result = pantry_groups([
    match([]),
    match(["lemon"]),
    match(["lemon", "parsley"]),
    match(["a", "b", "c"]),
    match(["a", "b", "c", "d"]),
  ]);
  expect(result.ready).toHaveLength(2);
  expect(result.almost).toHaveLength(2);
});
it("keeps similar-name checks uncertain and excludes only basic cooking staples", () => {
  const input = match(["salt", "black pepper", "water", "olive oil", "lemon"], ["chicken thighs"]);
  const { ready, almost } = pantry_groups([input]);
  expect(ready).toEqual([]);
  expect(almost[0].missing.map((i) => i.ingredient.item)).toEqual(["lemon"]);
  expect(almost[0].maybe[0].with).toBe("similar");
  expect(input.missing).toHaveLength(5);
  expect(pantry_groups([match(["chili oil", "bell pepper", "lemon", "parsley"])]).ready).toEqual([]);
});

it("uses the existing name normalizer for salt, pepper and oil variants", () => {
  const result = pantry_groups([match(["kosher salt", "extra-virgin olive oil", "salt and freshly ground black pepper", "lemon"])]);
  expect(result.ready).toHaveLength(1);
  expect(result.ready[0].missing.map((entry) => entry.ingredient.item)).toEqual(["lemon"]);
});
