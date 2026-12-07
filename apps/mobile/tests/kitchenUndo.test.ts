import { expect, it } from "vitest";
import { create_meal_plan, day_key } from "../src/planner/mealPlan";
import { create_pantry } from "../src/planner/pantryInventory";
import { create_portion_log } from "../src/log/portionLog";
import { parse_recipe } from "../src/recipes/parse";
import collection from "../src/recipes/collection.json";

const recipe = parse_recipe(collection["chana-masala"]);
const memory = () => {
  const data = new Map<string, string>();
  return {
    removeItem: async (key: string) => {
      data.delete(key);
    },
    getItem: async (key: string) => data.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      data.set(key, value);
    },
  };
};
it("restores a pantry amount and id once, persists it, and keeps accounts separate", async () => {
  const storage = memory();
  const pantry = create_pantry(storage, "alice");
  const {
    items: [item],
  } = await pantry.add({ name: "rice", quantity: "2", unit: "cups" });
  await pantry.remove(item.id);
  expect(await pantry.list()).toEqual([]);
  await pantry.restore(item);
  await pantry.restore(item);
  expect(await create_pantry(storage, "alice").list()).toEqual([item]);
  expect(await create_pantry(storage, "bob").list()).toEqual([]);
  await pantry.remove(item.id);
  await pantry.add({ name: "rice", quantity: "3", unit: "cups" });
  await expect(pantry.restore(item)).rejects.toThrow("already in your pantry");
  expect((await pantry.list())[0].quantity).toBe("3");
});
it("restores the exact planned meal including its list id and servings, once", async () => {
  const storage = memory();
  const plan = create_meal_plan(storage, "alice");
  const [entry] = await plan.add({ day: day_key(new Date()), meal: "dinner" }, { kind: "meal", recipe, servings: 8 });
  await plan.remove(entry.id);
  await plan.restore(entry);
  await plan.restore(entry);
  expect(await create_meal_plan(storage, "alice").list()).toEqual([entry]);
  expect(await create_meal_plan(storage, "bob").list()).toEqual([]);
});
it("restores a fractional drink snapshot without changing its version, time or recipe", async () => {
  const storage = memory();
  const log = create_portion_log(storage, "alice");
  const entry = await log.add({ kind: "cocktail", recipe, amount: 0.5, version: "Alcohol-free", at: "2026-12-07T18:00" });
  await log.remove(entry.id);
  expect(await log.list()).toEqual([]);
  await log.restore(entry);
  await log.restore(entry);
  expect(await create_portion_log(storage, "alice").get(entry.id)).toEqual(entry);
  expect(await create_portion_log(storage, "bob").list()).toEqual([]);
});

it("swaps in the same slot with a fresh shopping identity and preserves the old list", async () => {
  const { create_shopping_list } = await import("../src/planner/shoppingList");
  const { add_planned_to_list } = await import("../src/planner/planToList");
  const storage = memory();
  const plan = create_meal_plan(storage, "alice");
  const list = create_shopping_list(storage, "alice");
  const [entry] = await plan.add({ day: day_key(new Date()), meal: "dinner" }, { kind: "meal", recipe });
  await add_planned_to_list(list, [], [entry]);
  const swapped = { ...recipe, title: "Lime rice", ingredients: [{ amount: "1", unit: "", item: "lime" }] };
  const [next] = await plan.replace(entry.id, { kind: "meal", recipe: swapped, mine: true, saved_id: "mine" });
  expect(next).toMatchObject({ day: entry.day, meal: entry.meal, saved_id: "mine", mine: true });
  expect(next.id).not.toBe(entry.id);
  expect(await add_planned_to_list(list, [], [next])).toContain("Added ingredients for 1 recipe");
  expect((await list.list()).some((item) => item.name === "lime")).toBe(true);
  expect((await list.list()).length).toBeGreaterThan(1);
});
