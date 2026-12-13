// "Shopping list for the next 7 days" added every planned meal again each time it was tapped, so a second tap (or
// tapping again after planning one more meal) doubled the whole week. Each planned meal now goes on the list once.
import { describe, expect, it } from "vitest";
import { create_shopping_list, shopping_label, shopping_storage_name } from "../src/planner/shoppingList";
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
const ids = () => `d${++n}`;
const recipe = (title: string, items: [string, string, string][], servings = 2): Recipe => ({
  title,
  description: "",
  servings,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: items.map(([amount, unit, item]) => ({ amount, unit, item })),
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
});
const bowl = recipe("Rice bowl", [
  ["1", "cup", "rice"],
  ["2", "", "eggs"],
]);
const curry = recipe("Rice curry", [
  ["1/2", "cup", "rice"],
  ["1", "can", "coconut milk"],
]);
const labels = (items: { quantity: number | null }[]) => items.map((i) => shopping_label(i as never)).sort();

describe("the week's planned meals on the shopping list", () => {
  it("adds each planned meal once, however often the week is added", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const week = [{ id: "p1", recipe: bowl }];
    const first = await list.add_planned(week);
    expect(first).toMatchObject({ added: 1, already: 0 });
    const second = await list.add_planned(week);
    expect(second).toMatchObject({ added: 0, already: 1 });
    expect(labels(second.items)).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("after planning one more meal, adds only that meal; the same ingredient from two meals still adds up", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    await list.add_planned([{ id: "p1", recipe: bowl }]);
    const result = await list.add_planned([
      { id: "p1", recipe: bowl },
      { id: "p2", recipe: curry },
    ]);
    expect(result).toMatchObject({ added: 1, already: 1 });
    expect(labels(result.items)).toEqual(["1 1/2 cups rice", "1 can coconut milk", "2 eggs"]);
  });

  it("the same recipe planned on two days is two meals, so it is bought twice", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const { items } = await list.add_planned([
      { id: "mon", recipe: bowl },
      { id: "thu", recipe: bowl },
    ]);
    expect(labels(items)).toEqual(["2 cups rice", "4 eggs"]);
  });

  it("when a planned meal's servings go up, adds only the extra servings; going down adds nothing", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    await list.add_planned([{ id: "p1", recipe: bowl }]);
    const more = await list.add_planned([{ id: "p1", recipe: bowl, servings: 6 }]);
    expect(labels(more.items)).toEqual(["3 cups rice", "6 eggs"]);
    const fewer = await list.add_planned([{ id: "p1", recipe: bowl, servings: 4 }]);
    expect(fewer).toMatchObject({ added: 0, already: 1 });
    expect(labels(fewer.items)).toEqual(["3 cups rice", "6 eggs"]);
  });

  it("quick repeated taps add the week once", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const week = [{ id: "p1", recipe: bowl }];
    await Promise.all([list.add_planned(week), list.add_planned(week), list.add_planned(week)]);
    expect(labels(await list.list())).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("remembers what was added after the app is reopened", async () => {
    const storage = memory();
    await create_shopping_list(storage, "alice", { new_id: ids }).add_planned([{ id: "p1", recipe: bowl }]);
    const reopened = create_shopping_list(storage, "alice", { new_id: ids });
    expect(await reopened.add_planned([{ id: "p1", recipe: bowl }])).toMatchObject({ added: 0, already: 1 });
    expect(labels(await reopened.list())).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("ticking off and clearing ticked items keeps meals from coming back; clearing the list lets the week be added again", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const week = [{ id: "p1", recipe: bowl }];
    const { items } = await list.add_planned(week);
    for (const i of items) await list.toggle(i.id);
    await list.clear_checked();
    expect((await list.add_planned(week)).added).toBe(0);
    expect(await list.list()).toEqual([]);
    await list.clear_all();
    expect(labels((await list.add_planned(week)).items)).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("reads a list saved before this change (a plain array) without losing its items", async () => {
    const storage = memory();
    await storage.setItem(
      shopping_storage_name("alice"),
      JSON.stringify([{ id: "old", name: "milk", unit: "", quantity: null, extra: [], checked: false, from: [] }]),
    );
    const list = create_shopping_list(storage, "alice", { new_id: ids });
    expect((await list.list()).map((i) => i.name)).toEqual(["milk"]);
    const { items } = await list.add_planned([{ id: "p1", recipe: bowl }]);
    expect(items.map((i) => i.name).sort()).toEqual(["eggs", "milk", "rice"]);
  });

  it("a single recipe added from its own screen still adds once per tap, as before", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const { items } = await list.add_recipes([{ recipe: bowl }]);
    expect(labels(items)).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("a meal the pantry fully covers is not remembered, so it is added later once the pantry no longer has it", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const week = [{ id: "p1", recipe: bowl }];
    const first = await list.add_planned(week, { skip: () => true });
    expect(first).toMatchObject({ added: 0, already: 0, covered: 1, items: [] });
    expect(await list.planned_meals()).toBe(0);
    const later = await list.add_planned(week);
    expect(later).toMatchObject({ added: 1, covered: 0 });
    expect(labels(later.items)).toEqual(["1 cup rice", "2 eggs"]);
  });

  it("counts the planned meals it remembers, and clearing the list forgets them", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    await list.add_planned([
      { id: "p1", recipe: bowl },
      { id: "p2", recipe: curry },
    ]);
    expect(await list.planned_meals()).toBe(2);
    await list.clear_all();
    expect(await list.planned_meals()).toBe(0);
  });
});

it("resets only the planned-meal record on an empty list and preserves concurrent additions", async () => {
  const list = create_shopping_list(memory(), "reset", { new_id: ids });
  const week = [{ id: "p1", recipe: bowl }];
  await list.add_planned(week);
  // The reset never empties a populated list or permits it to be doubled.
  const before = await list.list();
  expect(await list.reset_planned_additions()).toEqual(before);
  expect((await list.add_planned(week)).added).toBe(0);
  for (const item of await list.list()) await list.toggle(item.id);
  await list.clear_checked();
  expect((await list.add_planned(week)).added).toBe(0);
  await list.reset_planned_additions();
  expect(await list.list()).toEqual([]);
  expect((await list.add_planned(week)).added).toBe(1);
  for (const item of await list.list()) await list.toggle(item.id);
  await list.clear_checked();
  await Promise.all([list.add_item("milk"), list.reset_planned_additions()]);
  expect((await list.list()).map(shopping_label)).toEqual(["milk"]);
  expect((await list.add_planned(week)).added).toBe(0);
});
