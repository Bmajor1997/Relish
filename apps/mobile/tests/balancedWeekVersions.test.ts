// "Plan a balanced week" for a vegetarian who saved a dish's regular recipe: the week plans the vegetarian version,
// and opening that planned dinner opens the vegetarian version, never the saved regular one (2026-12-09 review).
import { describe, expect, it, vi } from "vitest";
import type { CurrentRecipe } from "../src/AppContext";
import type { SavedRecipe } from "../src/recipes/types";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own class name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cover.jpg" }) } }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
const { bundled_version } = await import("../src/recipes/bundled");
const { dinner_candidates, recipe_key, week_so_far } = await import("../src/planner/balancedWeek");
const { open_candidate, saved_candidates } = await import("../src/planner/candidates");
const { diet_profile } = await import("../src/recipes/diets");

describe("diet versions in the balanced week", () => {
  it("plans and opens the vegetarian version of a saved regular dish", async () => {
    const id = "chicken-paprikash";
    const regular = bundled_version(id, null)!.recipe;
    const veggie = bundled_version(id, "vegetarian")!;
    expect(veggie.already).toBe(false);
    const saved: SavedRecipe[] = [
      {
        id: "s1",
        kind: "meal",
        recipe: regular,
        bundled_id: id,
        saved_at: "2026-12-01T00:00:00.000Z",
        photo_uri: null,
      } as unknown as SavedRecipe,
    ];
    const [planned] = dinner_candidates(saved_candidates(saved), ["vegetarian"]);
    expect(planned.recipe.title).toBe(veggie.recipe.title);
    expect(planned.saved_id).toBeUndefined();
    expect(planned.bundled_id).toBe(id);
    let opened: CurrentRecipe | null = null;
    await open_candidate(planned, saved, (value) => (opened = value));
    expect(opened).toMatchObject({ status: "ready", savedId: null });
    const recipe = (opened as unknown as { recipe: typeof regular }).recipe;
    expect(recipe.title).toBe(veggie.recipe.title);
    expect(diet_profile(recipe, "meal").fits).toContain("vegetarian");
  });
  it("keeps the saved copy when no diet is chosen", () => {
    const id = "chicken-paprikash";
    const saved = [{ id: "s1", kind: "meal", recipe: bundled_version(id, null)!.recipe, bundled_id: id } as unknown as SavedRecipe];
    expect(dinner_candidates(saved_candidates(saved), [])[0].saved_id).toBe("s1");
  });
});

it("excludes standalone catalog desserts and sides, including retitled saved copies, while keeping complete dinners", () => {
  const ids = ["creme-brulee", "french-fries", "mashed-potatoes", "baklava", "coleslaw", "potato-salad", "elote"];
  const candidates = ids.map((id) => ({ kind: "meal" as const, bundled_id: id, recipe: bundled_version(id, null)!.recipe }));
  expect(dinner_candidates(candidates, [])).toEqual([]);
  expect(
    dinner_candidates(
      candidates.map((c) => ({ ...c, saved_id: "saved-" + c.bundled_id, recipe: { ...c.recipe, title: "Family favourite" } })),
      [],
    ),
  ).toEqual([]);
  expect(
    dinner_candidates(
      candidates.map((c) => ({ kind: c.kind, recipe: c.recipe })),
      [],
    ),
  ).toEqual([]);
  for (const id of ["fish-and-chips", "bangers-and-mash", "chana-masala"])
    expect(dinner_candidates([{ kind: "meal", bundled_id: id, recipe: bundled_version(id, null)!.recipe }], [])).toHaveLength(1);
});

it("keeps savory pies and mains served with bread in balanced dinner candidates, including saved and personal copies", () => {
  for (const id of ["chicken-pot-pie", "shepherd-s-pie", "fish-pie", "rustic-ratatouille-bread"]) {
    const recipe = bundled_version(id, null)!.recipe;
    for (const candidate of [
      { kind: "meal" as const, recipe, bundled_id: id },
      { kind: "meal" as const, recipe, bundled_id: id, saved_id: "saved-" + id },
      { kind: "meal" as const, recipe, saved_id: "personal-" + id },
    ])
      expect(dinner_candidates([candidate], []), recipe.title).toHaveLength(1);
  }
});

it("deduplicates legacy Saved and planned dinners against their library identities", () => {
  const id = "chicken-paprikash";
  const recipe = bundled_version(id, null)!.recipe;
  const legacy = { id: "legacy", kind: "meal", recipe } as SavedRecipe;
  const [saved] = saved_candidates([legacy]);
  const library = { kind: "meal" as const, recipe, bundled_id: id };
  expect(saved.bundled_id).toBe(id);
  const veggie = { ...legacy, recipe: bundled_version(id, "vegetarian")!.recipe };
  expect(saved_candidates([veggie])[0].bundled_id).toBe(id);
  expect(dinner_candidates([saved, library], [])).toHaveLength(1);
  const planned = { kind: "meal" as const, recipe, saved_id: "legacy" };
  expect(recipe_key(planned)).toBe(recipe_key(library));
  expect(week_so_far([{ ...planned, id: "p1", day: "2026-12-09", meal: "dinner" }]).keys).toContain(recipe_key(library));
  expect(dinner_candidates(saved_candidates([legacy]), ["vegetarian"])[0].recipe.title).toBe(
    bundled_version(id, "vegetarian")!.recipe.title,
  );
});

it("keeps personal and AI recipes distinct from identically named library dishes", () => {
  const id = "chicken-paprikash";
  const recipe = bundled_version(id, null)!.recipe;
  for (const flag of [{ mine: true }, { ai: true }]) {
    const [saved] = saved_candidates([{ id: "custom", kind: "meal", recipe, ...flag } as SavedRecipe]);
    expect(saved.bundled_id).toBeUndefined();
    expect(recipe_key(saved)).toBe("custom");
    expect(dinner_candidates([saved, { kind: "meal", recipe, bundled_id: id }], [])).toHaveLength(2);
  }
});
