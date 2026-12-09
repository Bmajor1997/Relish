// Codex review of PR 118 (d2d3899): planned servings reach the shopping list, every plannable day is on the planner,
// and a recipe made with AI keeps its reminder when reopened from the plan.
import { describe, expect, it, vi } from "vitest";
import type { Recipe } from "../src/recipes/types";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("../src/recipes/bundled", () => ({ bundled_recipe: () => null, bundled_photo_uri: async () => null }));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: [] }));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async () => ({ status: "ready" }), saved_bundled_dish: () => null }));

const { create_meal_plan, plan_days, day_key, PLAN_AHEAD_DAYS } = await import("../src/planner/mealPlan");
const { create_shopping_list, shopping_label } = await import("../src/planner/shoppingList");
const { open_candidate, saved_candidates } = await import("../src/planner/candidates");

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `f${++n}`;
const bowl: Recipe = {
  title: "Rice bowl",
  description: "",
  servings: 2,
  prep_minutes: 5,
  cook_minutes: 20,
  ingredients: [{ amount: "1", unit: "cup", item: "rice" }],
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
};

describe("planned servings", () => {
  it("are kept with the plan and used for its shopping list", async () => {
    const storage = memory();
    const today = new Date(2026, 10, 29);
    await create_meal_plan(storage, "alice", { now: () => today, new_id: ids }).add(
      { day: day_key(today), meal: "dinner" },
      { kind: "meal", recipe: bowl, servings: 6 },
    );
    // Read back by a fresh store, as after restarting the app.
    const [entry] = await create_meal_plan(storage, "alice", { now: () => today }).list();
    expect(entry.servings).toBe(6);
    const { items } = await create_shopping_list(memory(), "alice", { new_id: ids }).add_recipes([
      { recipe: entry.recipe, servings: entry.servings },
    ]);
    expect(items.map(shopping_label)).toEqual(["3 cups rice"]);
  });

  it("the recipe's own yield isn't stored as a change", async () => {
    const plan = create_meal_plan(memory(), "alice", { now: () => new Date(2026, 10, 29), new_id: ids });
    const [entry] = await plan.add({ day: "2026-11-29", meal: "lunch" }, { kind: "meal", recipe: bowl, servings: 2 });
    expect(entry.servings).toBeUndefined();
  });
});

describe("planner dates", () => {
  it("shows every day a recipe can be planned for, up to the last one the plan accepts", async () => {
    const today = new Date(2026, 10, 29);
    const days = plan_days(today);
    expect(days).toHaveLength(PLAN_AHEAD_DAYS + 1);
    const last = days[days.length - 1];
    const plan = create_meal_plan(memory(), "alice", { now: () => today, new_id: ids });
    const [entry] = await plan.add({ day: last, meal: "dinner" }, { kind: "meal", recipe: bowl });
    expect(days).toContain(entry.day);
    const after = day_key(new Date(2026, 10, 29 + PLAN_AHEAD_DAYS + 1));
    await expect(plan.add({ day: after, meal: "dinner" }, { kind: "meal", recipe: bowl })).rejects.toThrow();
  });
});

describe("recipes made with AI", () => {
  it("keep their AI mark in the plan and when reopened from it", async () => {
    const storage = memory();
    const today = new Date(2026, 10, 29);
    await create_meal_plan(storage, "alice", { now: () => today, new_id: ids }).add(
      { day: day_key(today), meal: "dinner" },
      { kind: "meal", recipe: bowl, ai: true },
    );
    const [entry] = await create_meal_plan(storage, "alice", { now: () => today }).list();
    expect(entry.ai).toBe(true);
    const set_current = vi.fn();
    await open_candidate(entry, [], set_current);
    expect(set_current.mock.lastCall![0]).toMatchObject({ status: "ready", ai: true, recipe: { title: "Rice bowl" } });
    expect(mocks.push).toHaveBeenCalledWith("/recipe");
  });

  it("a library or typed recipe doesn't gain the mark, and Saved AI recipes carry it", async () => {
    const set_current = vi.fn();
    await open_candidate({ kind: "meal", recipe: bowl }, [], set_current);
    expect(set_current.mock.lastCall![0].ai).toBeUndefined();
    const [c] = saved_candidates([
      { id: "s1", saved_at: "2026-11-29T00:00:00.000Z", kind: "meal", recipe: bowl, photo_uri: null, ai: true },
    ]);
    expect(c.ai).toBe(true);
  });
});

// Codex review of 1a417d3.
describe("syncing a very large Saved", () => {
  it("never drops a recipe to fit the account copy, and doesn't upload over the limit", async () => {
    const { merge_saved, MAX_SYNCED } = await import("../src/saved/savedMerge");
    const { create_saved_recipes } = await import("../src/saved/savedRecipes");
    const { create_saved_sync, SyncLimitError } = await import("../src/saved/savedSync");
    const entry = (i: number, phone: string) => ({
      id: `${phone}${i}`,
      saved_at: new Date(Date.UTC(2026, 10, 1, 0, 0, i)).toISOString(),
      kind: "meal" as const,
      recipe: { ...bowl, title: `${phone} dish ${i}` },
      photo_uri: null,
    });
    const local = Array.from({ length: 300 }, (_, i) => entry(i, "here"));
    const remote = Array.from({ length: 300 }, (_, i) => entry(i, "there"));
    expect(merge_saved({ local, remote, local_removed: [], remote_removed: [] }).items).toHaveLength(600);

    const storage = memory();
    await storage.setItem("mealsandmixers.saved.v2.alice", JSON.stringify(local));
    const saved = create_saved_recipes(storage, "alice");
    const put = vi.fn();
    const api = { saved_sync_get: async () => ({ version: 4, items: remote as unknown[], removed: [] }), saved_sync_put: put };
    const failure = await create_saved_sync({ api, saved, uid: "alice" })
      .sync()
      .catch((e: unknown) => e);
    expect(failure).toBeInstanceOf(SyncLimitError);
    expect((failure as Error).message).toMatch(/600 saved recipes.*up to 500/);
    expect(put).not.toHaveBeenCalled();
    expect(await saved.list()).toHaveLength(600);
    expect(MAX_SYNCED).toBe(500);
  });
});

describe("ingredient forms", () => {
  it("dried isn't fresh and cooked isn't uncooked, for matches, shopping and the pantry", async () => {
    const { match_ingredient } = await import("../src/planner/ingredientNames");
    const { create_pantry, pantry_keys } = await import("../src/planner/pantryInventory");
    const pantry = create_pantry(memory(), "alice", { new_id: ids });
    await pantry.add({ name: "dried basil" });
    const { items } = await pantry.add({ name: "cooked rice" });
    const added = await pantry.add({ name: "rice" });
    expect(added.duplicate).toBeUndefined();
    expect(added.items.map((i) => i.name)).toEqual(["cooked rice", "dried basil", "rice"]);
    const have = pantry_keys(items);
    expect(match_ingredient("fresh basil leaves", have).strength).toBe("missing");
    expect(match_ingredient("1 cup uncooked rice", have).strength).toBe("missing");
    expect(match_ingredient("2 tsp dried basil", have).strength).toBe("have");
    // Plain "basil" in the pantry is only a possible match for fresh basil, so the shopping list keeps it.
    const plain = pantry_keys([{ id: "b", name: "basil", quantity: "", unit: "", updated_at: "" }]);
    expect(match_ingredient("fresh basil", plain).strength).toBe("maybe");
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const { skipped } = await list.add_recipes(
      [{ recipe: { ...bowl, ingredients: [{ amount: "1", unit: "cup", item: "fresh basil" }] } }],
      {
        skip: (item) => match_ingredient(item, have).strength === "have",
      },
    );
    expect(skipped).toEqual([]);
  });
});

// Codex review of 074e4e4.
describe("opening a planned recipe", () => {
  it("starts at the servings it was planned for, from the plan copy or from Saved", async () => {
    const set_current = vi.fn();
    await open_candidate({ kind: "meal", recipe: bowl, servings: 6 }, [], set_current);
    expect(set_current.mock.lastCall![0]).toMatchObject({ status: "ready", servings: 6 });
    await open_candidate(
      { kind: "meal", recipe: bowl, saved_id: "s1", servings: 6 },
      [{ id: "s1", saved_at: "2026-11-29T00:00:00.000Z", kind: "meal", recipe: bowl, photo_uri: null }],
      set_current,
    );
    expect(set_current.mock.lastCall![0]).toMatchObject({ status: "ready", servings: 6 });
    await open_candidate({ kind: "meal", recipe: bowl }, [], set_current);
    expect(set_current.mock.lastCall![0].servings).toBeUndefined();
  });
});

describe("after Premium ends", () => {
  it("brings the account's synced recipes onto this phone, read only", async () => {
    const { create_saved_recipes } = await import("../src/saved/savedRecipes");
    const { create_saved_sync } = await import("../src/saved/savedSync");
    const saved = create_saved_recipes(memory(), "alice");
    await saved.save("meal", { ...bowl, title: "Here already" });
    const kept = [0, 1].map((i) => ({
      id: `k${i}`,
      saved_at: `2026-11-2${i}T00:00:00.000Z`,
      kind: "meal",
      recipe: { ...bowl, title: `Kept ${i}` },
      photo_uri: null,
    }));
    const put = vi.fn();
    const sync = create_saved_sync({
      api: { saved_sync_get: async () => ({ version: 7, items: kept, removed: [] }), saved_sync_put: put },
      saved,
      uid: "alice",
    });
    expect(await sync.restore()).toBe(2);
    expect((await saved.list()).map((s) => s.recipe.title).sort()).toEqual(["Here already", "Kept 0", "Kept 1"]);
    expect(put).not.toHaveBeenCalled();
    const empty = create_saved_sync({
      api: { saved_sync_get: async () => ({ version: 0, items: [], removed: [] }), saved_sync_put: put },
      saved,
      uid: "alice",
    });
    expect(await empty.restore()).toBe(0);
  });
});

// Codex review of c14d9eb.
describe("a full shopping list", () => {
  it("refuses a recipe that doesn't fit instead of adding part of it, counting ticked items", async () => {
    const { MAX_ITEMS, ShoppingListFullError } = await import("../src/planner/shoppingList");
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    for (let i = 0; i < MAX_ITEMS - 1; i += 1) await list.add_item(`item ${i}`);
    const ticked = (await list.list())[0];
    await list.toggle(ticked.id);
    const two = {
      ...bowl,
      ingredients: [
        { amount: "1", unit: "cup", item: "rice" },
        { amount: "1", unit: "can", item: "beans" },
      ],
    };
    await expect(list.add_recipes([{ recipe: two }])).rejects.toBeInstanceOf(ShoppingListFullError);
    await expect(list.add_ingredients(two.ingredients, "Rice and beans")).rejects.toBeInstanceOf(ShoppingListFullError);
    const after = await list.list();
    expect(after).toHaveLength(MAX_ITEMS - 1);
    expect(after.some((i) => i.name === "rice")).toBe(false);
    // One that fits still goes on, and so does one already on the list (added together, no new row).
    expect((await list.add_recipes([{ recipe: bowl }])).items).toHaveLength(MAX_ITEMS);
    expect((await list.add_recipes([{ recipe: bowl }])).items).toHaveLength(MAX_ITEMS);
    await expect(list.add_item("one more")).rejects.toBeInstanceOf(ShoppingListFullError);
    expect(await list.clear_checked()).toHaveLength(MAX_ITEMS - 1);
  });
});

// Codex review of b0ee02c.
describe("a failed storage read", () => {
  const flaky = () => {
    const data = new Map<string, string>();
    let fail = false;
    return {
      data,
      fail_reads: (on: boolean) => {
        fail = on;
      },
      getItem: async (k: string) => {
        if (fail) throw new Error("storage unavailable");
        return data.get(k) ?? null;
      },
      setItem: async (k: string, v: string) => void data.set(k, v),
      removeItem: async (k: string) => void data.delete(k),
    };
  };

  it("stops a plan, pantry or shopping list change instead of overwriting what's stored", async () => {
    const { create_pantry } = await import("../src/planner/pantryInventory");
    const storage = flaky();
    const today = new Date(2026, 10, 29);
    const plan = create_meal_plan(storage, "alice", { now: () => today, new_id: ids });
    const pantry = create_pantry(storage, "alice", { new_id: ids });
    const list = create_shopping_list(storage, "alice", { new_id: ids });
    await plan.add({ day: day_key(today), meal: "dinner" }, { kind: "meal", recipe: bowl });
    await pantry.add({ name: "eggs" });
    await list.add_item("milk");
    const before = new Map(storage.data);

    storage.fail_reads(true);
    await expect(plan.remove("no-such-entry")).rejects.toThrow("storage unavailable");
    await expect(plan.add({ day: day_key(today), meal: "lunch" }, { kind: "meal", recipe: bowl })).rejects.toThrow();
    await expect(pantry.remove("no-such-item")).rejects.toThrow();
    await expect(pantry.add({ name: "rice" })).rejects.toThrow();
    await expect(list.clear_checked()).rejects.toThrow();
    await expect(list.add_item("bread")).rejects.toThrow();
    expect(storage.data).toEqual(before);

    // Once reads work again, everything is still there, and the stores keep working.
    storage.fail_reads(false);
    expect((await plan.list()).map((e) => e.recipe.title)).toEqual(["Rice bowl"]);
    expect((await pantry.list()).map((i) => i.name)).toEqual(["eggs"]);
    expect((await list.add_item("bread")).map((i) => i.name)).toEqual(["milk", "bread"]);
  });

  it("still reads damaged data as empty rather than failing every time", async () => {
    const storage = flaky();
    await storage.setItem("mealsandmixers.plan.v2.alice", "{not json");
    expect(await create_meal_plan(storage, "alice").list()).toEqual([]);
  });
});

// Codex review of 35c8f45.
describe("range amounts on the shopping list", () => {
  const highball = (title: string, amount: string): Recipe => ({
    ...bowl,
    title,
    ingredients: [{ amount, unit: "", item: "thin jalapeño slices" }],
  });
  it("adds ranges end to end, and a range and a number together, so the week isn't short", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    let items = (await list.add_recipes([{ recipe: highball("Highball", "1–2") }, { recipe: highball("Highball", "1-2") }])).items;
    expect(items.map(shopping_label)).toEqual(["2-4 thin jalapeño slices"]);
    items = (await list.add_recipes([{ recipe: highball("Spicy margarita", "1") }])).items;
    expect(items.map(shopping_label)).toEqual(["3-5 thin jalapeño slices"]);
    // Scaled to servings like any amount: a 2-serving recipe planned for 4.
    const fresh = create_shopping_list(memory(), "alice", { new_id: ids });
    expect((await fresh.add_recipes([{ recipe: highball("Highball", "1-2"), servings: 4 }])).items.map(shopping_label)).toEqual([
      "2-4 thin jalapeño slices",
    ]);
  });

  it("keeps a range when edited, and words like 'a pinch' are listed once", async () => {
    const list = create_shopping_list(memory(), "alice", { new_id: ids });
    const [item] = (
      await list.add_recipes([
        { recipe: { ...bowl, ingredients: [{ amount: "a pinch", unit: "", item: "salt" }] } },
        { recipe: { ...bowl, title: "Other", ingredients: [{ amount: "a pinch", unit: "", item: "salt" }] } },
      ])
    ).items;
    expect(shopping_label(item)).toBe("salt (a pinch)");
    const [edited] = await list.update(item.id, { name: "limes", amount: "2-3", unit: "" });
    expect(shopping_label(edited)).toBe("2-3 limes");
    const [single] = await list.update(item.id, { name: "limes", amount: "4", unit: "" });
    expect(single.high).toBeUndefined();
    expect(shopping_label(single)).toBe("4 limes");
  });
});
