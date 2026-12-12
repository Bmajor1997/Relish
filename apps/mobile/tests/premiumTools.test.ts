// Premium tools on the phone: Saved folders and sync merging, the shopping list, the meal planner, and checking the
// server's nutrition and pantry replies.
import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../src/api/client";
import { clear_account_device_data } from "../src/auth/deleteAccount";
import { ALWAYS_FREE, PAYWALL_REASONS, PREMIUM_FEATURES, paywall_eyebrow } from "../src/paywall/plans";
import { create_meal_plan, day_key, day_label, week_ahead } from "../src/planner/mealPlan";
import { create_pantry } from "../src/planner/pantryInventory";
import {
  add_recipe_to_list,
  create_shopping_list,
  shopping_label,
  shopping_list_text,
  type ShoppingItem,
} from "../src/planner/shoppingList";
import { parse_nutrition, parse_pantry, parse_saved_list } from "../src/recipes/parse";
import { filter_saved } from "../src/recipes/search";
import type { Recipe, SavedRecipe } from "../src/recipes/types";
import { merge_saved } from "../src/saved/savedMerge";
import { create_saved_recipes } from "../src/saved/savedRecipes";
import { create_saved_sync } from "../src/saved/savedSync";

const recipe = (title: string, ingredients: [string, string, string][] = [["1", "cup", "water"]], servings = 2): Recipe => ({
  title,
  description: "",
  servings,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: ingredients.map(([amount, unit, item]) => ({ amount, unit, item })),
  steps: ["Cook."],
  allergens: [],
  cocktail: null,
  note: "",
});
const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
const clock = (start = Date.parse("2026-11-27T10:00:00.000Z")) => {
  let t = start;
  return () => new Date((t += 1000));
};
let n = 0;
const ids = () => `id${++n}`;

describe("shopping list", () => {
  it("adds the same ingredient in the same unit together, scales to servings, and keeps vague amounts", () => {
    let list: ShoppingItem[] = [];
    list = add_recipe_to_list(
      list,
      recipe("Rice bowl", [
        ["1", "cup", "rice"],
        ["1", "", "onion, diced"],
        ["", "", "salt"],
      ]),
      { new_id: ids },
    );
    list = add_recipe_to_list(
      list,
      recipe(
        "Fried rice",
        [
          ["1/2", "cups", "Rice"],
          ["2", "tablespoons", "soy sauce"],
          ["a pinch", "", "salt"],
        ],
        1,
      ),
      {
        new_id: ids,
        servings: 2,
      },
    );
    const labels = list.map(shopping_label);
    expect(labels).toContain("2 cups rice");
    expect(labels).toContain("1 onion");
    expect(labels).toContain("4 tbsp soy sauce");
    expect(labels).toContain("salt (a pinch)");
    expect(list.find((i) => i.name === "rice")!.from).toEqual(["Rice bowl", "Fried rice"]);
  });

  it("never adds onto an item already in the cart, and shares only what's left to buy", () => {
    let list = add_recipe_to_list([], recipe("A", [["1", "lb", "chicken breast"]]), { new_id: ids });
    list = list.map((i) => ({ ...i, checked: true }));
    list = add_recipe_to_list(list, recipe("B", [["2", "lb", "chicken breast"]]), { new_id: ids });
    expect(list.map((i) => [shopping_label(i), i.checked])).toEqual([
      ["1 lb chicken breast", true],
      ["2 lb chicken breast", false],
    ]);
    expect(shopping_list_text(list)).toBe("Shopping list\n\n• 2 lb chicken breast");
  });

  it("is kept per account, and quick taps never undo each other", async () => {
    const storage = memory();
    const alice = create_shopping_list(storage, "alice", { new_id: ids });
    await alice.add_recipes([
      {
        recipe: recipe("Soup", [
          ["2", "", "carrots"],
          ["1", "", "leek"],
        ]),
      },
    ]);
    const items = await alice.list();
    await Promise.all(items.map((i) => alice.toggle(i.id)));
    expect((await alice.list()).every((i) => i.checked)).toBe(true);
    await alice.add_item("  paper towels ");
    expect((await alice.clear_checked()).map(shopping_label)).toEqual(["paper towels"]);
    expect(await create_shopping_list(storage, "bob").list()).toEqual([]);
  });
});

describe("meal planner", () => {
  const today = new Date(2026, 10, 27);
  it("lists the seven days ahead with readable names", () => {
    const week = week_ahead(today);
    expect(week).toHaveLength(7);
    expect(week[0]).toBe("2026-11-27");
    expect(week[6]).toBe("2026-12-03");
    expect(day_label(week[0], today)).toBe("Today");
    expect(day_label(week[1], today)).toBe("Tomorrow");
    expect(day_label(week[2], today)).toMatch(/Sun.*Nov.*29/);
  });

  it("adds to a day and meal, moves, removes, keeps one copy per meal, and forgets days long past", async () => {
    const storage = memory();
    let now = new Date(2026, 10, 27, 12);
    const plan = create_meal_plan(storage, "alice", { now: () => now, new_id: ids });
    await plan.add({ day: "2026-11-28", meal: "dinner" }, { kind: "meal", recipe: recipe("Soup"), saved_id: "s1" });
    await plan.add({ day: "2026-11-27", meal: "drinks" }, { kind: "cocktail", recipe: recipe("Gimlet"), bundled_id: "gimlet" });
    const twice = await plan.add({ day: "2026-11-28", meal: "dinner" }, { kind: "meal", recipe: recipe("soup") });
    expect(twice.map((e) => [e.day, e.meal, e.recipe.title])).toEqual([
      ["2026-11-27", "drinks", "Gimlet"],
      ["2026-11-28", "dinner", "Soup"],
    ]);
    const soup = twice[1];
    const moved = await plan.move(soup.id, { day: "2026-11-27", meal: "lunch" });
    expect(moved.map((e) => [e.day, e.meal, e.recipe.title])).toEqual([
      ["2026-11-27", "lunch", "Soup"],
      ["2026-11-27", "drinks", "Gimlet"],
    ]);
    expect(moved[0].saved_id).toBe("s1");
    expect((await plan.remove(moved[1].id)).map((e) => e.recipe.title)).toEqual(["Soup"]);
    expect(await create_meal_plan(storage, "bob").list()).toEqual([]);
    await expect(plan.add({ day: "not a day", meal: "dinner" }, { kind: "meal", recipe: recipe("x") })).rejects.toThrow();
    await expect(plan.add({ day: "2027-06-01", meal: "dinner" }, { kind: "meal", recipe: recipe("x") })).rejects.toThrow(/four weeks/);
    now = new Date(2026, 11, 20);
    expect(await plan.list()).toEqual([]);
  });

  it("refuses a seventh recipe in one meal, including by moving one there", async () => {
    const plan = create_meal_plan(memory(), "alice", { now: () => new Date(2026, 10, 27), new_id: ids });
    for (let i = 0; i < 6; i += 1) await plan.add({ day: "2026-11-27", meal: "dinner" }, { kind: "meal", recipe: recipe(`Dish ${i}`) });
    await expect(plan.add({ day: "2026-11-27", meal: "dinner" }, { kind: "meal", recipe: recipe("One more") })).rejects.toThrow(
      /already has 6/,
    );
    const lunch = await plan.add({ day: "2026-11-27", meal: "lunch" }, { kind: "meal", recipe: recipe("Lunch") });
    await expect(plan.move(lunch.find((e) => e.meal === "lunch")!.id, { day: "2026-11-27", meal: "dinner" })).rejects.toThrow();
  });
});

describe("Saved folders", () => {
  it("moves a recipe into and out of a folder, keeps it when saved again, and filters by it", async () => {
    const saved = create_saved_recipes(memory(), "alice", { now: clock(), new_id: ids });
    const soup = await saved.save("meal", recipe("Soup"));
    await saved.save("meal", recipe("Stew"));
    await saved.set_folder(soup.id, "  Weeknight ");
    expect(await saved.folders()).toEqual(["Weeknight"]);
    await saved.save("meal", recipe("Soup"));
    const list = await saved.list();
    expect(list.find((s) => s.recipe.title === "Soup")!.folder).toBe("Weeknight");
    expect(filter_saved(list, "", "all", "Weeknight").map((s) => s.recipe.title)).toEqual(["Soup"]);
    await saved.set_folder(list[0].id, null);
    expect(await saved.folders()).toEqual([]);
  });
});

const entry = (title: string, saved_at: string, extra: Partial<SavedRecipe> = {}): SavedRecipe => ({
  id: `${title}-${saved_at}`,
  saved_at,
  kind: "meal",
  recipe: recipe(title),
  photo_uri: null,
  ...extra,
});

describe("merging Saved with the account's copy", () => {
  it("keeps the newest change, this phone's id and photo, and recipes from both phones", () => {
    const local = [entry("Soup", "2026-11-01T00:00:00.000Z", { photo_uri: "file:///soup.jpg" }), entry("Stew", "2026-11-02T00:00:00.000Z")];
    const remote = [
      entry("soup", "2026-11-01T00:00:00.000Z", { id: "other", updated_at: "2026-11-05T00:00:00.000Z", folder: "Weeknight" }),
      entry("Curry", "2026-11-03T00:00:00.000Z"),
    ];
    const { items } = merge_saved({ local, remote, local_removed: [], remote_removed: [] });
    expect(items.map((i) => i.recipe.title)).toEqual(["Curry", "Stew", "soup"]);
    const soup = items.find((i) => i.recipe.title === "soup")!;
    expect(soup).toMatchObject({ id: local[0].id, photo_uri: "file:///soup.jpg", folder: "Weeknight" });
  });

  it("a removal wins over older copies, and saving again after it brings the recipe back", () => {
    const local = [entry("Soup", "2026-11-01T00:00:00.000Z")];
    const gone = merge_saved({ local, remote: [], local_removed: [], remote_removed: [{ key: "soup", at: "2026-11-02T00:00:00.000Z" }] });
    expect(gone.items).toEqual([]);
    expect(gone.removed).toEqual([{ key: "soup", at: "2026-11-02T00:00:00.000Z" }]);
    const back = merge_saved({
      local: [entry("Soup", "2026-11-03T00:00:00.000Z")],
      remote: [],
      local_removed: [],
      remote_removed: [{ key: "soup", at: "2026-11-02T00:00:00.000Z" }],
    });
    expect(back.items).toHaveLength(1);
    expect(back.removed).toEqual([]);
  });

  it("removing on this phone is remembered, so the account's older copy doesn't bring it back", async () => {
    const saved = create_saved_recipes(memory(), "alice", { now: clock(), new_id: ids });
    const soup = await saved.save("meal", recipe("Soup"));
    await saved.remove(soup.id);
    const merged = await saved.apply_sync({ items: [{ ...soup, id: "elsewhere" }], removed: [] });
    expect(merged.items).toEqual([]);
    expect(merged.removed.map((r) => r.key)).toEqual(["soup"]);
    expect(await saved.list()).toEqual([]);
  });

  it("drops a phone's photo file from what other phones read", () => {
    const [item] = parse_saved_list([
      { ...entry("Soup", "2026-11-01T00:00:00.000Z"), photo_uri: "https://evil.example/x.jpg", folder: "x".repeat(41) },
    ]);
    expect(item.photo_uri).toBeNull();
    expect(item.folder).toBeUndefined();
  });
});

describe("syncing Saved", () => {
  it("merges the account's copy, sends the result, and merges again when another phone got there first", async () => {
    const saved = create_saved_recipes(memory(), "alice", { now: clock(), new_id: ids });
    await saved.save("meal", recipe("Soup"));
    const server = { version: 3, items: [entry("Curry", "2026-11-03T00:00:00.000Z")] as unknown[], removed: [] as unknown[] };
    let conflicts = 1;
    const api = {
      saved_sync_get: vi.fn(async () => ({ ...server })),
      saved_sync_put: vi.fn(async (input: { base_version: number; items: SavedRecipe[] }) => {
        if (conflicts-- > 0) {
          server.version += 1;
          throw new ApiError("Saved changed on another phone.", 409, "SYNC_CONFLICT");
        }
        expect(input.base_version).toBe(server.version);
        server.items = input.items;
        return ++server.version;
      }),
    };
    await create_saved_sync({ api, saved, uid: "alice" }).sync();
    expect(api.saved_sync_get).toHaveBeenCalledTimes(2);
    expect((await saved.list()).map((s) => s.recipe.title).sort()).toEqual(["Curry", "Soup"]);
    expect((server.items as SavedRecipe[]).map((s) => s.recipe.title).sort()).toEqual(["Curry", "Soup"]);
  });

  it("runs one sync at a time and sends a change made during it straight after", async () => {
    const saved = create_saved_recipes(memory(), "alice", { now: clock(), new_id: ids });
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => (release = r));
    let version = 0;
    const api = {
      saved_sync_get: vi.fn(async () => {
        await gate;
        return { version, items: [], removed: [] };
      }),
      saved_sync_put: vi.fn(async () => ++version),
    };
    const sync = create_saved_sync({ api, saved, uid: "alice" });
    const first = sync.sync();
    const second = sync.sync();
    release();
    await Promise.all([first, second]);
    expect(api.saved_sync_get).toHaveBeenCalledTimes(2);
  });
});

describe("server replies are checked again", () => {
  it("accepts a nutrition estimate and refuses an impossible one", () => {
    const ok = {
      calories: 400,
      protein_g: 30,
      carbs_g: 40,
      fat_g: 12,
      fiber_g: 3,
      sugar_g: 5,
      sodium_mg: 700,
      confidence: "medium",
      note: "",
    };
    expect(parse_nutrition(ok).calories).toBe(400);
    expect(() => parse_nutrition({ ...ok, fat_g: -1 })).toThrow();
    expect(() => parse_nutrition({ ...ok, confidence: "sure" })).toThrow();
  });

  it("reads pantry ideas and a photo with no food", () => {
    const ideas = parse_pantry({
      kind: "food",
      ingredients: ["eggs", 3],
      ideas: [
        { name: "Frittata", kind: "meal", uses: ["eggs"], missing: [] },
        { name: "", kind: "meal" },
      ],
    });
    expect(ideas).toEqual({
      kind: "food",
      ingredients: ["eggs"],
      ideas: [{ name: "Frittata", kind: "meal", uses: ["eggs"], missing: [] }],
    });
    expect(parse_pantry({ kind: "not_food", reason: "unusable" })).toMatchObject({ kind: "not_food", reason: "unusable" });
    expect(() => parse_pantry({ kind: "food", ideas: [] })).toThrow();
  });
});

describe("paywall and account data", () => {
  it("names each Premium tool on the paywall, and keeps allergy safety out of Premium", () => {
    for (const reason of PAYWALL_REASONS) expect(paywall_eyebrow(reason)).toMatch(/\S/);
    expect(paywall_eyebrow("planner")).toBe("MEAL PLANNING AND SMART SHOPPING WITH PREMIUM");
    const listed = PREMIUM_FEATURES.map((f) => `${f.title} ${f.detail}`).join(" ");
    expect(listed).not.toMatch(/allergen|cook mode|shar|portion log|plant-packed/i);
    expect(PREMIUM_FEATURES.map((f) => f.title)).toEqual([
      "Unlimited scans",
      "My Recipes",
      "Every diet version",
      "Plan the week",
      "Scan your pantry",
      "Nutrition estimates",
      "Unlimited Saved",
    ]);
    expect(ALWAYS_FREE).toMatch(/allergens.*built-in nutrition.*Portion log.*shopping list.*manual pantry/);
  });

  it("deleting the account clears its plan, pantry, shopping list and removed-recipe record on this phone", async () => {
    const storage = memory();
    await create_meal_plan(storage, "alice").add({ day: day_key(new Date()), meal: "dinner" }, { kind: "meal", recipe: recipe("Soup") });
    await create_pantry(storage, "alice").add({ name: "eggs" });
    await create_shopping_list(storage, "alice").add_item("milk");
    const saved = create_saved_recipes(storage, "alice");
    await saved.remove((await saved.save("meal", recipe("Soup"))).id);
    await create_shopping_list(storage, "bob").add_item("eggs");
    await clear_account_device_data(storage, "alice", () => {});
    expect([...storage.data.keys()].filter((k) => k.includes("alice"))).toEqual([]);
    expect([...storage.data.keys()].some((k) => k.includes("bob"))).toBe(true);
  });
});
