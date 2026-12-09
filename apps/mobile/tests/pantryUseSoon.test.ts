// The pantry's dates for "Use soon": items kept before the change count from the first run (and that is saved), adding
// an item again or marking it fresh starts its date over, and matches that use "Use soon" items come first.
import { describe, expect, it } from "vitest";
import { create_pantry, pantry_keys, pantry_storage_name } from "../src/planner/pantryInventory";
import { best_matches, use_soon_first, uses_soon } from "../src/planner/pantryMatch";
import type { Recipe } from "../src/recipes/types";

const memory = (seed: Record<string, string> = {}) => {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
const recipe = (title: string, items: string[]): Recipe => ({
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
});

describe("pantry dates", () => {
  it("gives older items the first run's time, once", async () => {
    const storage = memory({
      [pantry_storage_name("a")]: JSON.stringify([
        { id: "1", name: "spinach", quantity: "", unit: "", updated_at: "2026-01-01T00:00:00.000Z" },
      ]),
    });
    let clock = new Date("2026-12-09T12:00:00.000Z");
    const pantry = create_pantry(storage, "a", { now: () => clock });
    expect((await pantry.list())[0].added_at).toBe("2026-12-09T12:00:00.000Z");
    expect(JSON.parse(storage.data.get(pantry_storage_name("a"))!)[0].added_at).toBe("2026-12-09T12:00:00.000Z");
    clock = new Date("2026-12-12T12:00:00.000Z");
    expect((await pantry.list())[0].added_at).toBe("2026-12-09T12:00:00.000Z");
  });
  it("starts the date over when added again or marked fresh, but not when edited", async () => {
    let clock = new Date("2026-12-01T00:00:00.000Z");
    const pantry = create_pantry(memory(), "a", { now: () => clock });
    const [item] = (await pantry.add({ name: "basil" })).items;
    clock = new Date("2026-12-05T00:00:00.000Z");
    expect((await pantry.update(item.id, { name: "basil", quantity: "1", unit: "bunch" }))[0].added_at).toBe("2026-12-01T00:00:00.000Z");
    expect((await pantry.mark_fresh(item.id))[0].added_at).toBe("2026-12-05T00:00:00.000Z");
    clock = new Date("2026-12-08T00:00:00.000Z");
    expect((await pantry.add({ name: "Basil" })).items[0].added_at).toBe("2026-12-08T00:00:00.000Z");
  });
});

describe("use soon first", () => {
  it("moves matches that use Use soon items up, more of them first, and keeps the rest in order", () => {
    const keys = pantry_keys([{ name: "rice" }, { name: "spinach" }, { name: "mushrooms" }]);
    const matches = best_matches(
      [
        { kind: "meal", recipe: recipe("A rice", ["rice"]) },
        { kind: "meal", recipe: recipe("B spinach rice", ["rice", "spinach"]) },
        { kind: "meal", recipe: recipe("C everything", ["rice", "spinach", "mushrooms"]) },
      ],
      keys,
    );
    const soon = new Set(["spinach", "mushrooms"]);
    expect(use_soon_first(matches, soon).map((m) => m.recipe.title)).toEqual(["C everything", "B spinach rice", "A rice"]);
    expect(uses_soon(use_soon_first(matches, soon)[0], soon)).toEqual(["spinach", "mushrooms"]);
    expect(use_soon_first(matches, new Set()).map((m) => m.recipe.title)).toEqual(matches.map((m) => m.recipe.title));
  });
});
