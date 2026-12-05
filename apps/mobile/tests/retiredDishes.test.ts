// Duplicate recipes consolidated after the 2026-12-02 audit: one dish stays, the other is removed and its id mapped in
// "retired_ids" in data/curated-photos/manifest.json. A saved recipe, meal plan or Recently viewed entry that kept the
// retired id still finds a dish and its photo, and the retired name still finds the recipe in search.
import { describe, expect, it, vi } from "vitest";
import { bundled_recipe, bundled_version, find_bundled_dish } from "../src/recipes/bundled";
import { COLLECTION, RETIRED_IDS } from "../src/recipes/collectionPhotos";
import { current_dish_id, dish_by_id } from "../src/recipes/dishById";
import { DEFAULT_EXPLORE_FILTERS, explore_entries, explore_results } from "../src/recipes/exploreCatalog";
import { open_candidate } from "../src/planner/candidates";
import { viewed_items } from "../src/recipes/recentItems";
import { create_recently_viewed, recent_storage_name } from "../src/recipes/recentlyViewed";
import { related_dishes } from "../src/recipes/related";
import { find_collection_dish } from "../src/recipes/shelves";
import { saved_as_current, saved_bundled_dish } from "../src/saved/savedCover";
import type { Recipe, SavedRecipe } from "../src/recipes/types";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({ localUri: "file:///cover.jpg", downloadAsync: async () => {} }) } }));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));

const MERGED = [
  { retired: "mujadara-lentils-rice", kept: "mujaddara-rice-lentils", old_name: "Mujadara (Lentils and Rice with Onions)" },
  { retired: "sesame-peanut-noodles", kept: "peanut-sesame-noodles-with-cucumber", old_name: "Sesame Peanut Noodles" },
];

describe("consolidated duplicates", () => {
  it("the app shows one of each dish, and remembers where the other went", () => {
    for (const { retired, kept } of MERGED) {
      expect(
        COLLECTION.some((d) => d.id === retired),
        retired,
      ).toBe(false);
      expect(
        COLLECTION.some((d) => d.id === kept),
        kept,
      ).toBe(true);
      expect(RETIRED_IDS[retired]).toBe(kept);
      expect(current_dish_id(retired)).toBe(kept);
    }
    expect(current_dish_id("margarita")).toBe("margarita");
    expect(dish_by_id("no-such-dish")).toBeNull();
    expect(dish_by_id(undefined)).toBeNull();
    // A retired id never points at another retired id or at nothing.
    for (const [from, to] of Object.entries(RETIRED_IDS)) {
      expect(RETIRED_IDS[to], from).toBeUndefined();
      expect(
        COLLECTION.some((d) => d.id === to),
        from,
      ).toBe(true);
    }
  });

  it("a saved recipe, a Recently viewed entry or Related that kept the old id finds the kept dish", () => {
    for (const { retired, kept, old_name } of MERGED) {
      expect(dish_by_id(retired)?.id).toBe(kept);
      expect(find_collection_dish(retired)?.id).toBe(kept);
      const saved = { id: "s1", saved_at: "", kind: "meal", recipe: { title: old_name } as Recipe, photo_uri: null, bundled_id: retired };
      expect(saved_bundled_dish(saved as SavedRecipe)?.id, retired).toBe(kept);
      expect(viewed_items([{ type: "bundled", id: retired }]).map((v) => v.dish?.id)).toEqual([kept]);
      expect(related_dishes(retired)).toEqual(related_dishes(kept));
    }
  });

  it("the old name opens and finds the kept recipe, and is offered once", () => {
    const entries = explore_entries(null);
    for (const { kept, old_name } of MERGED) {
      expect(find_bundled_dish("meal", old_name)?.id).toBe(kept);
      const hits = explore_results(entries, DEFAULT_EXPLORE_FILTERS, old_name).map((r) => r.dish.id);
      expect(hits[0], old_name).toBe(kept);
    }
    for (const spelling of ["mujadara", "mujaddara", "Mujadara"]) {
      const hits = explore_results(entries, DEFAULT_EXPLORE_FILTERS, spelling).map((r) => r.dish.id);
      expect(hits, spelling).toEqual(["mujaddara-rice-lentils"]);
    }
  });

  it("Related never lists a retired dish", () => {
    const retired = new Set(Object.keys(RETIRED_IDS));
    for (const dish of COLLECTION) for (const r of related_dishes(dish.id)) expect(retired.has(r.id), `${dish.id} -> ${r.id}`).toBe(false);
  });
});

describe("Recently viewed with a retired id (Codex, PR #152)", () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      data,
      getItem: async (k: string) => data.get(k) ?? null,
      setItem: async (k: string, v: string) => void data.set(k, v),
      removeItem: async (k: string) => void data.delete(k),
    };
  };
  const old = { type: "bundled" as const, id: "mujadara-lentils-rice" };
  const kept = { type: "bundled" as const, id: "mujaddara-rice-lentils" };

  it("shows a dish once when history holds both its retired id and its kept id, newest first", async () => {
    const storage = memory();
    storage.data.set(recent_storage_name("u"), JSON.stringify([kept, { type: "bundled", id: "margarita" }, old]));
    const list = await create_recently_viewed(storage, "u").list();
    expect(list.map((e) => (e.type === "bundled" ? e.id : ""))).toEqual(["mujaddara-rice-lentils", "margarita"]);
    const shown = viewed_items([old, kept, { type: "bundled", id: "margarita" }]).map((v) => v.key);
    expect(shown).toEqual(["b|mujaddara-rice-lentils", "b|margarita"]);
  });

  it("opening the dish again keeps one entry, under the kept id", async () => {
    const storage = memory();
    storage.data.set(recent_storage_name("u"), JSON.stringify([{ type: "bundled", id: "margarita" }, old]));
    const recent = create_recently_viewed(storage, "u");
    await recent.add(old);
    expect((await recent.list()).map((e) => (e.type === "bundled" ? e.id : ""))).toEqual(["mujaddara-rice-lentils", "margarita"]);
    await recent.add(kept);
    expect((await recent.list()).map((e) => (e.type === "bundled" ? e.id : ""))).toEqual(["mujaddara-rice-lentils", "margarita"]);
  });
});

it("reopens retired snapshots with the canonical cover and Related ID while preserving the old recipe", async () => {
  for (const { retired, kept, old_name } of MERGED) {
    const recipe = { ...bundled_recipe(dish_by_id(kept)!)!, title: old_name };
    const candidate = { kind: "meal" as const, recipe, bundled_id: retired };
    const saved = await saved_as_current({ ...candidate, id: "s", saved_at: "", photo_uri: null });
    const set_current = vi.fn();
    await open_candidate(candidate, [], set_current);
    for (const opened of [saved, set_current.mock.lastCall![0]]) {
      expect(opened.recipe.title).toBe(old_name);
      expect(opened.bundledId).toBeUndefined();
      expect(opened.localPhoto).toBe("file:///cover.jpg");
      expect(related_dishes(opened.coverDishId).length).toBeGreaterThan(0);
      expect(opened.coverDishId).toBe(kept);
    }
  }
});

it("reopens a previously saved or planned vegan version with the corrected ingredients", async () => {
  const id = "cilbir-turkish-eggs";
  const corrected = bundled_version(id, "vegan")!.recipe;
  const stale = { ...corrected, ingredients: [{ amount: "1", unit: "cup", item: "dairy-free yogurt" }] };
  const candidate = { kind: "meal" as const, recipe: stale, bundled_id: id };
  const saved = await saved_as_current({ ...candidate, id: "s", saved_at: "", photo_uri: null });
  const set_current = vi.fn();
  await open_candidate(candidate, [], set_current);
  expect(saved.recipe).toEqual(corrected);
  expect(set_current.mock.lastCall![0].recipe).toEqual(corrected);
});

it("keeps the old history after a read failure and serializes writes from different store instances", async () => {
  const initial = { type: "bundled" as const, id: "margarita" };
  const later = { type: "bundled" as const, id: "moscow-mule" };
  const latest = { type: "bundled" as const, id: "daiquiri" };
  const data = new Map([[recent_storage_name("u"), JSON.stringify([initial])]]);
  const storage = {
    getItem: vi.fn(async (key: string) => data.get(key) ?? null),
    setItem: async (key: string, value: string) => void data.set(key, value),
    removeItem: async (key: string) => void data.delete(key),
  };
  const recent = create_recently_viewed(storage, "u");
  storage.getItem.mockRejectedValueOnce(new Error("temporary read failure"));
  await expect(recent.add(later)).rejects.toThrow("temporary read failure");
  expect(await recent.list()).toEqual([initial]);
  await Promise.all([recent.add(later), create_recently_viewed(storage, "u").add(latest)]);
  expect(await recent.list()).toEqual([latest, later, initial]);
});
