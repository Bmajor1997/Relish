// A recipe made with AI whose second check didn't finish keeps its "not double-checked" warning wherever it is reopened.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CurrentRecipe } from "../src/AppContext";
import type { Recipe } from "../src/recipes/types";

vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { open_candidate, saved_candidates } = await import("../src/planner/candidates");
const { create_meal_plan } = await import("../src/planner/mealPlan");
const { generated_as_current, record_viewed } = await import("../src/recipes/recentItems");
const { create_recently_viewed } = await import("../src/recipes/recentlyViewed");
const { NO_IMAGE } = await import("../src/recipes/types");

type Ready = Extract<CurrentRecipe, { status: "ready" }>;
const made: Recipe = {
  title: "Ube cheesecake",
  description: "",
  servings: 4,
  prep_minutes: 5,
  cook_minutes: 10,
  ingredients: [{ amount: "1", unit: "cup", item: "cream cheese" }],
  steps: ["Bake."],
  // Milk is left out, so reopening adds it and makes a new recipe object.
  allergens: [],
  cocktail: null,
  note: "",
};
const data = new Map<string, string>();
const storage = {
  getItem: async (key: string) => data.get(key) ?? null,
  setItem: async (key: string, value: string) => void data.set(key, value),
  removeItem: async (key: string) => void data.delete(key),
};
const on_screen = (unchecked: boolean): Ready => ({
  status: "ready",
  kind: "meal",
  recipe: made,
  guesses: [{ name: made.title, confidence: "high", image: NO_IMAGE }],
  selected: 0,
  image: NO_IMAGE,
  localPhoto: null,
  savedId: null,
  picked: true,
  ai: true,
  ...(unchecked ? { uncheckedRecipe: made } : {}),
});
/** What the recipe page asks before it shows the warning. */
const warns = (opened: Ready) => opened.uncheckedRecipe === opened.recipe;

describe.each([true, false])("a recipe with unchecked: %s", (unchecked) => {
  beforeEach(() => data.clear());

  it("reopens the same from Recently viewed", async () => {
    record_viewed(create_recently_viewed(storage, "alice"), on_screen(unchecked), made.title);
    await vi.waitFor(() => expect(data.size).toBe(1));
    const [entry] = await create_recently_viewed(storage, "alice").list();
    if (entry.type !== "generated") throw new Error("Expected a recipe made with AI");
    const opened = generated_as_current(entry);
    expect(opened.recipe.allergens).toEqual(["milk"]);
    expect(warns(opened)).toBe(unchecked);
  });

  it("reopens the same from the meal plan, even after it leaves Saved", async () => {
    const options = { new_id: () => "p1", now: () => new Date(2026, 11, 7, 12) };
    const [candidate] = saved_candidates([
      { id: "s1", kind: "meal", recipe: made, photo_uri: null, saved_at: "2026-12-07T12:00:00Z", ai: true, unchecked } as never,
    ]);
    await create_meal_plan(storage, "alice", options).add({ day: "2026-12-07", meal: "dinner" }, candidate);
    const [planned] = await create_meal_plan(storage, "alice", options).list();
    const set_current = vi.fn();
    await open_candidate(planned, [], set_current);
    expect(warns(set_current.mock.lastCall![0])).toBe(unchecked);
  });
});

describe("an everyday drink without a photo yet", () => {
  beforeEach(() => data.clear());

  it("is in Recently viewed after it is opened, and reopens as the app's own recipe, not as one made with AI", async () => {
    const { viewed_items } = await import("../src/recipes/recentItems");
    const { everyday_drink } = await import("../src/recipes/everydayDrinks");
    const drink = everyday_drink("mint-lemonade")!;
    const candidate = { kind: "cocktail" as const, recipe: drink.recipe, bundled_id: drink.id };
    const set_current = vi.fn();
    await open_candidate(candidate, [], set_current);
    record_viewed(create_recently_viewed(storage, "alice"), set_current.mock.lastCall![0], drink.name);
    await vi.waitFor(() => expect(data.size).toBe(1));
    // Kept by its id, so it shows its photo here as soon as it has one.
    const entries = await create_recently_viewed(storage, "alice").list();
    expect(entries).toEqual([{ type: "bundled", id: drink.id }]);
    const [item] = viewed_items(entries);
    expect([item.name, item.kind]).toEqual([drink.name, "cocktail"]);
    const opened = generated_as_current(item.entry!);
    expect(opened.recipe).toEqual(drink.recipe);
    expect(opened.ai).toBeUndefined();
  });
});
