// Codex review of e90182a: a planned diet or meat/dairy version of a library dish opens as itself, not as the library
// original, so its diet labels and options come from its own ingredients.
import { expect, it, vi } from "vitest";
import type { Recipe } from "../src/recipes/types";

const library: Recipe = {
  title: "Chana Masala",
  description: "",
  servings: 4,
  prep_minutes: 10,
  cook_minutes: 30,
  ingredients: [{ amount: "2", unit: "cans", item: "chickpeas" }],
  steps: ["Simmer."],
  allergens: [],
  cocktail: null,
  note: "",
};
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("../src/recipes/collectionPhotos", () => ({
  COLLECTION: [{ id: "chana-masala", name: "Chana Masala", kind: "meal", aliases: [], source: 1 }],
  RETIRED_IDS: {},
}));
vi.mock("../src/recipes/bundled", () => ({
  bundled_recipe: () => library,
  bundled_photo_uri: async () => "file:///chana.jpg",
  current_bundled_copy: (_dish: unknown, _regular: Recipe, title: string) => (title === library.title ? library : null),
}));
vi.mock("../src/saved/savedCover", () => ({ saved_as_current: async () => ({ status: "ready" }) }));
const { open_candidate } = await import("../src/planner/candidates");

it("opens a planned version with meat added as itself: no library link, so no 'Already vegan'", async () => {
  const set_current = vi.fn();
  const with_chicken = {
    ...library,
    title: "Chana Masala with chicken",
    ingredients: [...library.ingredients, { amount: "1", unit: "lb", item: "chicken" }],
  };
  await open_candidate({ kind: "meal", recipe: with_chicken, bundled_id: "chana-masala" }, [], set_current);
  const opened = set_current.mock.lastCall![0];
  expect(opened.bundledId).toBeUndefined();
  expect(opened.coverDishId).toBe("chana-masala");
  expect(opened.recipe.title).toBe("Chana Masala with chicken");
  expect(opened.guesses[0].name).toBe("Chana Masala with chicken");
  expect(opened.localPhoto).toBe("file:///chana.jpg");
});

it("opens the unchanged library recipe linked to its dish, as the library has it now", async () => {
  const set_current = vi.fn();
  const older_copy = { ...library, note: "an older note" };
  await open_candidate({ kind: "meal", recipe: older_copy, bundled_id: "chana-masala" }, [], set_current);
  const opened = set_current.mock.lastCall![0];
  expect(opened.bundledId).toBe("chana-masala");
  expect(opened.recipe).toBe(library);
});
it("can open cooking directly and cancels stale Home openings before changing the current recipe or navigating", async () => {
  const { router } = await import("expo-router");
  const set_current = vi.fn();
  vi.mocked(router.push).mockClear();
  const candidate = { kind: "meal" as const, recipe: library, bundled_id: "chana-masala" };
  await open_candidate(candidate, [], set_current, "/cook", () => false);
  expect(set_current).not.toHaveBeenCalled();
  expect(router.push).not.toHaveBeenCalled();
  await open_candidate(candidate, [], set_current, "/cook", () => true);
  expect(set_current).toHaveBeenCalledWith(expect.objectContaining({ status: "ready", bundledId: "chana-masala" }));
  expect(router.push).toHaveBeenCalledWith("/cook");
});
