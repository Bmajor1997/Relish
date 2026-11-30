// The shopping list's Undo (put back exactly the item removed, once) and "Add missing to my list" from the pantry
// (each missing ingredient goes on once for that recipe, so a second tap or a later visit never doubles it).
import { describe, expect, it } from "vitest";
import { create_shopping_list, shopping_label } from "../src/planner/shoppingList";
import type { Ingredient } from "../src/recipes/types";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `u${++n}`;
const ing = (amount: string, unit: string, item: string): Ingredient => ({ amount, unit, item });

describe("Undo after removing an item", () => {
  it("puts the item back as it was, in its place, and never twice", async () => {
    const list = create_shopping_list(memory(), "a", { new_id: ids });
    await list.add_ingredients([ing("1", "cup", "rice"), ing("2", "", "limes"), ing("1-2", "", "jalapeños")], "Rice bowl");
    let items = await list.toggle((await list.list())[1].id);
    const lime = items[1];
    expect(lime.checked).toBe(true);
    items = await list.remove(lime.id);
    expect(items.map((i) => i.name)).toEqual(["rice", "jalapeños"]);

    items = await list.restore(lime, 1);
    expect(items.map((i) => i.name)).toEqual(["rice", "limes", "jalapeños"]);
    expect(items[1]).toEqual(lime);
    // A second Undo (a quick double tap) adds nothing.
    items = await list.restore(lime, 1);
    expect(items).toHaveLength(3);

    // A range keeps both ends.
    const pepper = items[2];
    await list.remove(pepper.id);
    items = await list.restore(pepper, 2);
    expect(shopping_label(items[2])).toBe("1-2 jalapeños");
  });
});

describe("Add missing to my list", () => {
  it("adds each missing ingredient once for the recipe, however often it is tapped", async () => {
    const list = create_shopping_list(memory(), "a", { new_id: ids });
    const missing = [ing("1", "cup", "rice"), ing("2", "tbsp", "soy sauce"), ing("", "", "water")];
    const first = await list.add_missing(missing, "Fried rice");
    expect(first.added).toEqual(["rice", "soy sauce"]);
    expect(first.already).toEqual([]);
    const [again, third] = await Promise.all([list.add_missing(missing, "Fried rice"), list.add_missing(missing, "Fried rice")]);
    expect(again.added).toEqual([]);
    expect(again.already).toEqual(["rice", "soy sauce"]);
    expect(third.added).toEqual([]);
    expect((await list.list()).map(shopping_label)).toEqual(["1 cup rice", "2 tbsp soy sauce"]);
  });

  it("still adds for another recipe, adds only what is new, and adds again once the item is bought", async () => {
    const list = create_shopping_list(memory(), "a", { new_id: ids });
    await list.add_missing([ing("1", "cup", "rice")], "Fried rice");
    // Another recipe needing rice adds its own cup.
    const other = await list.add_missing([ing("1", "cup", "rice"), ing("1", "", "egg")], "Rice pudding");
    expect(other.added).toEqual(["rice", "egg"]);
    expect((await list.list()).map(shopping_label)).toEqual(["2 cups rice", "1 egg"]);
    // Back to the first recipe: only its new ingredient is added.
    const more = await list.add_missing([ing("1", "cup", "rice"), ing("2", "", "scallions")], "Fried rice");
    expect(more).toMatchObject({ added: ["scallions"], already: ["rice"] });
    expect((await list.list()).map(shopping_label)).toEqual(["2 cups rice", "1 egg", "2 scallions"]);
    // Rice bought (ticked): needing it again is a new purchase.
    const rice = (await list.list())[0];
    await list.toggle(rice.id);
    const after = await list.add_missing([ing("1", "cup", "rice")], "Fried rice");
    expect(after.added).toEqual(["rice"]);
  });

  it("keeps the list as it was when the list can't be read", async () => {
    const store = memory();
    const list = create_shopping_list(store, "a", { new_id: ids });
    await list.add_missing([ing("1", "cup", "rice")], "Fried rice");
    const broken = { ...store, getItem: async () => Promise.reject(new Error("disk")) };
    await expect(create_shopping_list(broken, "a", { new_id: ids }).add_missing([ing("1", "", "egg")], "X")).rejects.toThrow();
    expect((await list.list()).map(shopping_label)).toEqual(["1 cup rice"]);
  });
});
