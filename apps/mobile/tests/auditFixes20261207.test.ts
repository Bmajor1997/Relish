// Fixes for the 2026-12-07 main-branch audit: lost writes across store objects (F2), "6 to 8" ranges on the
// shopping list (F3), the two wrong covers (F4), the Portion log's backup wording (F5), the Premium nutrition line (F6)
// and Shaft's description (F7).
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import { log_entry_for } from "../src/log/logEntry";
import { PREMIUM_FEATURES } from "../src/paywall/plans";
import { create_meal_plan } from "../src/planner/mealPlan";
import { create_pantry } from "../src/planner/pantryInventory";
import { create_shopping_list, parse_amount, shopping_label } from "../src/planner/shoppingList";
import { create_portion_log } from "../src/log/portionLog";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { parse_recipe } from "../src/recipes/parse";
import { parse_range, scale_amount } from "../src/recipes/scale";
import type { Recipe } from "../src/recipes/types";

const R = recipes as unknown as Record<string, unknown>;
// The Log screen imports React Native, so its note is read from the source rather than imported.
const LOG_STORAGE_NOTE = /LOG_STORAGE_NOTE =\s*"([^"]+)"/.exec(
  readFileSync(new URL("../src/log/LogView.tsx", import.meta.url), "utf8"),
)![1];

/** Storage whose reads and writes each take a moment, so overlapping changes really overlap. */
const slow_storage = () => {
  const data = new Map<string, string>();
  const later = <T>(value: T) => new Promise<T>((resolve) => setTimeout(() => resolve(value), 3));
  return {
    data,
    getItem: (k: string) => later(data.get(k) ?? null),
    setItem: (k: string, v: string) => later(void data.set(k, v)),
    removeItem: (k: string) => later(void data.delete(k)),
  };
};
let n = 0;
const new_id = () => `id${++n}`;
const today = new Date(2026, 11, 7, 12);
const day = (offset: number) => {
  const d = new Date(2026, 11, 7 + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const recipe = (title: string): Recipe => ({
  title,
  description: "",
  servings: 2,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: [{ amount: "1", unit: "cup", item: "rice" }],
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
});

describe("F2: two store objects for the same account never lose each other's changes", () => {
  it("shopping list", async () => {
    const storage = slow_storage();
    const [a, b] = [create_shopping_list(storage, "alice", { new_id }), create_shopping_list(storage, "alice", { new_id })];
    await Promise.all([a.add_item("milk"), b.add_item("eggs")]);
    const names = (await create_shopping_list(storage, "alice").list()).map((i) => i.name).sort();
    expect(names).toEqual(["eggs", "milk"]);
  });
  it("meal plan", async () => {
    const storage = slow_storage();
    const opts = { now: () => today, new_id };
    const [a, b] = [create_meal_plan(storage, "alice", opts), create_meal_plan(storage, "alice", opts)];
    await Promise.all([
      a.add({ day: day(0), meal: "dinner" }, { kind: "meal", recipe: recipe("Rice bowl") }),
      b.add({ day: day(1), meal: "dinner" }, { kind: "meal", recipe: recipe("Rice curry") }),
    ]);
    expect((await create_meal_plan(storage, "alice", opts).list()).map((e) => e.recipe.title).sort()).toEqual(["Rice bowl", "Rice curry"]);
  });
  it("pantry", async () => {
    const storage = slow_storage();
    const [a, b] = [create_pantry(storage, "alice", { new_id }), create_pantry(storage, "alice", { new_id })];
    await Promise.all([a.add({ name: "eggs" }), b.add({ name: "spinach" })]);
    expect((await create_pantry(storage, "alice").list()).map((i) => i.name)).toEqual(["eggs", "spinach"]);
  });
  it("Portion log", async () => {
    const storage = slow_storage();
    const mojito = parse_recipe(R["mojito"]);
    const [a, b] = [create_portion_log(storage, "alice", { new_id }), create_portion_log(storage, "alice", { new_id })];
    const entry = (at: string) => log_entry_for("cocktail", mojito, { diet: null, amount: 1, at });
    await Promise.all([a.add(entry("2026-12-07T19:00")), b.add(entry("2026-12-07T20:00"))]);
    expect(await create_portion_log(storage, "alice").list()).toHaveLength(2);
  });
  it("adds, ticks and removes that overlap across a recreated store all survive", async () => {
    const storage = slow_storage();
    const first = create_shopping_list(storage, "alice", { new_id });
    const [milk] = await first.add_item("milk");
    const second = create_shopping_list(storage, "alice", { new_id });
    await Promise.all([first.toggle(milk.id), second.add_item("eggs"), first.add_item("rice"), second.remove(milk.id)]);
    expect((await create_shopping_list(storage, "alice").list()).map((i) => i.name).sort()).toEqual(["eggs", "rice"]);
  });
  it("different accounts stay separate", async () => {
    const storage = slow_storage();
    await Promise.all([create_shopping_list(storage, "alice").add_item("milk"), create_shopping_list(storage, "bob").add_item("eggs")]);
    expect((await create_shopping_list(storage, "alice").list()).map((i) => i.name)).toEqual(["milk"]);
    expect((await create_shopping_list(storage, "bob").list()).map((i) => i.name)).toEqual(["eggs"]);
  });
  it("the Kitchen badge hears a change made through another store object for the same account", async () => {
    const storage = slow_storage();
    const heard: number[] = [];
    create_shopping_list(storage, "alice").subscribe((items) => heard.push(items.length));
    await create_shopping_list(storage, "alice").add_item("milk");
    expect(heard).toEqual([1]);
  });
});

describe('F3: "to" ranges add up on the shopping list', () => {
  it("reads hyphen, en dash and to ranges the same way, for scaling and the list", () => {
    for (const text of ["6-8", "6–8", "6 to 8"]) {
      expect(parse_range(text)).toEqual({ low: 6, high: 8 });
      expect(parse_amount(text)).toEqual({ low: 6, high: 8 });
    }
    expect(parse_range("1/2 to 1")).toEqual({ low: 0.5, high: 1 });
    expect(parse_range("2")).toBeNull();
    expect(scale_amount("6 to 8", 2)).toBe("12 to 16");
    expect(scale_amount("6-8", 2)).toBe("12-16");
  });
  it("Bourbon Smash planned on two days needs 12-16 mint leaves", async () => {
    const smash = parse_recipe(R["bourbon-smash"]);
    const mint = smash.ingredients.find((i) => /mint/i.test(i.item))!;
    expect(mint.amount).toMatch(/\bto\b/);
    const list = create_shopping_list(slow_storage(), "alice", { new_id });
    const { items, added } = await list.add_planned([
      { id: "monday", recipe: smash },
      { id: "tuesday", recipe: smash },
    ]);
    expect(added).toBe(2);
    const line = items.map(shopping_label).find((l) => /mint/i.test(l))!;
    expect(line).toMatch(/^12-16 /);
    expect(line).not.toMatch(/\(/);
    // Adding the same week again still adds nothing.
    const again = await list.add_planned([
      { id: "monday", recipe: smash },
      { id: "tuesday", recipe: smash },
    ]);
    expect(again.added).toBe(0);
    expect(again.items.map(shopping_label).find((l) => /mint/i.test(l))).toBe(line);
  });
  it("a to range and a hyphen range of the same thing add together, scaled", async () => {
    const list = create_shopping_list(slow_storage(), "alice", { new_id });
    const one = { ...recipe("A"), servings: 1, ingredients: [{ amount: "6 to 8", unit: "", item: "mint leaves" }] };
    const two = { ...recipe("B"), servings: 1, ingredients: [{ amount: "2-3", unit: "", item: "mint leaves" }] };
    const { items } = await list.add_recipes([{ recipe: one, servings: 2 }, { recipe: two }]);
    expect(items.map(shopping_label)).toEqual(["14-19 mint leaves"]);
  });
});

describe("F4 and F7: recipe covers and text", () => {
  it("bundles Ghanaian Red Red and Black Rose with recipe references and replacement covers", () => {
    const old_covers = {
      "ghanaian-red-red": "256ac7d5ccb158c83f2cf45f1e3ff0c9ec50f8264aa3ff200f0dcb189d3017ea",
      "black-rose": "64d53ef99cc26a51fca5838c6acdffd7f2adf64d7a8438fbc68cb89407301220",
    };
    for (const [id, old_hash] of Object.entries(old_covers)) {
      expect(COLLECTION.some((dish) => dish.id === id)).toBe(true);
      expect(parse_recipe(R[id]).note).toMatch(/reference:.*https:\/\//i);
      const cover = readFileSync(new URL(`../../../data/curated-photos/${id}.jpg`, import.meta.url));
      expect(createHash("sha256").update(cover).digest("hex")).not.toBe(old_hash);
    }
  });
  it("Shaft's description matches its dairy-free ingredients", () => {
    const shaft = parse_recipe(R["shaft"]);
    expect(shaft.ingredients.some((i) => /cream|milk/i.test(i.item))).toBe(false);
    expect(shaft.description).not.toMatch(/cream/i);
  });
});

describe("F5 and F6: wording matches what the app does", () => {
  it("the Portion log doesn't promise that nothing backs it up", () => {
    expect(LOG_STORAGE_NOTE).not.toMatch(/isn't (synced or )?backed up/i);
    expect(LOG_STORAGE_NOTE).toMatch(/Automatic calorie estimates send/);
    expect(LOG_STORAGE_NOTE).toMatch(/phone's own backup/);
  });
  it("Premium doesn't advertise nutrition for any recipe (My Recipes don't get estimates)", () => {
    const nutrition = PREMIUM_FEATURES.find((f) => f.icon === "nutrition-outline")!;
    expect(`${nutrition.title} ${nutrition.detail}`).not.toMatch(/any recipe/i);
    expect(nutrition.detail).toBe("For dishes and drinks you snap");
  });
});
