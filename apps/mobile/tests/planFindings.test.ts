// Codex review of PR 118 (d2d3899): planned servings reach the shopping list, every plannable day is on the planner,
// and a recipe made with AI keeps its reminder when reopened from the plan.
import { describe, expect, it, vi } from "vitest";
import type { Recipe } from "../src/recipes/types";

const mocks = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("expo-router", () => ({ router: { push: mocks.push } }));
vi.mock("../src/recipes/bundled", () => ({ bundled_recipe: () => null, bundled_photo_uri: async () => null }));
vi.mock("../src/recipes/collectionPhotos", () => ({ COLLECTION: [] }));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async () => ({ status: "ready" }) }));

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
