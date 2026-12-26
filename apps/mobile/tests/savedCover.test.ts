// Saved recipes keep the right cover photo through saving, the phone's storage, reopening the app and the card.
import { describe, expect, it, vi } from "vitest";
import { bundled_recipe, find_bundled_dish } from "../src/recipes/bundled";
import { curated_non_alcoholic } from "../src/recipes/curatedVersions";
import { create_saved_recipes, saved_storage_name } from "../src/saved/savedRecipes";
import { saved_as_current, saved_cover } from "../src/saved/savedCover";
import { first_working, saved_photo_of, viewed_items } from "../src/recipes/recentItems";
import type { Recipe } from "../src/recipes/types";

vi.mock("expo-asset", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- react-test-renderer's and expo-asset's own method names
  Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cache/gimlet.jpg", uri: "asset:/gimlet" }) },
}));

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
const image_uri = (path: string | null) => (path ? `https://api.example${path}` : null);
const ai_recipe: Recipe = {
  title: "Ube cheesecake",
  description: "",
  servings: 8,
  prep_minutes: 1,
  cook_minutes: 1,
  ingredients: [{ amount: "1", unit: "cup", item: "ube halaya" }],
  steps: ["Bake."],
  allergens: ["milk"],
  cocktail: null,
  note: "",
};

describe("saved recipe covers", () => {
  const gimlet = find_bundled_dish("cocktail", "Gimlet")!;
  const gimlet_recipe = { ...ai_recipe, title: "Gimlet" };

  it("a saved bundled dish shows its own photo after the app opens again, without copying it", async () => {
    const storage = memory();
    const keep_photo = vi.fn(async () => "file:///docs/recipe-photos/x.jpg");
    const saved = create_saved_recipes(storage, "alice", { photos: { keep_photo, remove_photo: vi.fn() } });
    await saved.save("cocktail", gimlet_recipe, "asset:/gimlet", { bundled_id: gimlet.id });
    expect(keep_photo).not.toHaveBeenCalled();
    // A new list over the same storage stands in for reopening the app.
    const [item] = await create_saved_recipes(storage, "alice").list();
    expect(item.bundled_id).toBe("gimlet");
    expect(saved_cover(item, image_uri)).toEqual({ source: gimlet.source, uri: null, fallback_uri: null });
    const reopened = await saved_as_current(item);
    expect(reopened).toMatchObject({ localPhoto: "file:///cache/gimlet.jpg", bundledId: "gimlet", savedId: item.id });
  });

  it("a recipe whose second check didn't finish still says so after the app opens again", async () => {
    const storage = memory();
    const saved = create_saved_recipes(storage, "alice");
    await saved.save("meal", ai_recipe, null, { ai: true, unchecked: true });
    const [item] = await create_saved_recipes(storage, "alice").list();
    const reopened = await saved_as_current(item);
    expect(reopened.uncheckedRecipe).toBe(reopened.recipe);
    // Saved again from a checked copy, the warning goes.
    await saved.save("meal", ai_recipe, null, { ai: true });
    const [checked] = await saved.list();
    expect((await saved_as_current(checked)).uncheckedRecipe).toBeUndefined();
  });

  it("a bundled dish saved before the dish id was kept (no photo) gets its photo back by name", async () => {
    const storage = memory();
    await storage.setItem(
      "mealsandmixers.saved.v2.alice",
      JSON.stringify([{ id: "old", saved_at: "2026-11-20", kind: "cocktail", recipe: gimlet_recipe, photo_uri: null }]),
    );
    const [item] = await create_saved_recipes(storage, "alice").list();
    expect(saved_cover(item, image_uri).source).toBe(gimlet.source);
  });

  it("an AI recipe keeps its copy, falls back to the library photo, and never borrows a bundled photo", async () => {
    const storage = memory();
    const saved = create_saved_recipes(storage, "alice", {
      photos: { keep_photo: async () => "file:///docs/recipe-photos/u.jpg", remove_photo: vi.fn() },
    });
    await saved.save("meal", ai_recipe, "https://api.example/images/ube.jpg", { ai: true, image_url: "/images/ube.jpg" });
    const [item] = await create_saved_recipes(storage, "alice").list();
    expect(saved_cover(item, image_uri)).toEqual({
      source: null,
      uri: "file:///docs/recipe-photos/u.jpg",
      fallback_uri: "https://api.example/images/ube.jpg",
    });
    // Without a kept copy (cover photos off, or a failed download), the library photo is used.
    expect(saved_cover({ ...item, photo_uri: null }, image_uri).uri).toBe("https://api.example/images/ube.jpg");
    // An AI recipe that happens to share a bundled dish's name keeps its own picture.
    expect(saved_cover({ ...item, recipe: gimlet_recipe, kind: "cocktail", photo_uri: null, image_url: undefined }, image_uri)).toEqual({
      source: null,
      uri: null,
      fallback_uri: null,
    });
    expect((await saved_as_current(item)).image).toEqual({ status: "ready", url: "/images/ube.jpg" });
  });

  it("a saved written non-alcoholic version survives reading Saved again", async () => {
    const storage = memory();
    const regular = {
      ...gimlet_recipe,
      ingredients: [{ amount: "2", unit: "oz", item: "gin" }],
      cocktail: {
        glass: "coupe",
        garnish: "lime wheel",
        alcoholic: true,
        non_alcoholic_version: "Shake lime juice, syrup and a few cucumber slices and top with tonic water.",
      },
    };
    const version = curated_non_alcoholic(regular)!;
    expect(version.ingredients).toEqual([]);
    await create_saved_recipes(storage, "alice").save("cocktail", version, null, { bundled_id: gimlet.id });
    const list = await create_saved_recipes(storage, "alice").list();
    expect(list.map((s) => s.recipe.title)).toEqual(["Gimlet (non-alcoholic)"]);
  });
  it("saving an AI recipe again with no cover on screen keeps its kept cover (from Recently viewed)", async () => {
    const storage = memory();
    const remove_photo = vi.fn();
    const saved = create_saved_recipes(storage, "alice", {
      photos: { keep_photo: async () => "file:///docs/recipe-photos/u.jpg", remove_photo },
    });
    await saved.save("meal", ai_recipe, "https://api.example/images/ube.jpg", { ai: true, image_url: "/images/ube.jpg" });
    // Reopened from Recently viewed: no cover on screen, nothing to copy.
    await saved.save("meal", ai_recipe, null, { ai: true });
    const list = await create_saved_recipes(storage, "alice").list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ photo_uri: "file:///docs/recipe-photos/u.jpg", image_url: "/images/ube.jpg" });
    expect(remove_photo).not.toHaveBeenCalled();
  });

  it("Recently viewed shows the same kept cover as Saved for an AI recipe", async () => {
    const storage = memory();
    const saved = create_saved_recipes(storage, "alice", {
      photos: { keep_photo: async () => "file:///docs/recipe-photos/u.jpg", remove_photo: vi.fn() },
    });
    await saved.save("meal", ai_recipe, "https://api.example/x.jpg", { ai: true });
    const [item] = viewed_items([{ type: "generated", kind: "meal", name: "Ube cheesecake", recipe: ai_recipe, image_url: null }]);
    expect(saved_photo_of(item, await saved.list())).toBe("file:///docs/recipe-photos/u.jpg");
    expect(saved_photo_of(item, [])).toBeNull();
    // A missing saved copy, then a library photo that fails too (offline), end at the artwork instead of retrying.
    const both = ["file:///gone.jpg", "https://api.example/images/u.jpg"];
    expect(first_working(both, [])).toBe(both[0]);
    expect(first_working(both, [both[0]])).toBe(both[1]);
    expect(first_working(both, both)).toBeNull();
  });

  it("a saved bundled dish opens as the library has it now, so later corrections reach it", async () => {
    const storage = memory();
    const old = { ...bundled_recipe(gimlet)!, description: "Gin and lime cordial, shaken crisp." };
    await create_saved_recipes(storage, "alice").save("cocktail", old, null, { bundled_id: gimlet.id });
    const [item] = await create_saved_recipes(storage, "alice").list();
    const reopened = await saved_as_current(item);
    expect(reopened.recipe.description).toBe(bundled_recipe(gimlet)!.description);
    expect(reopened.recipe.description).not.toContain("cordial");
    // A saved alcohol-free version of a library drink opens as it is made now (allergens recalculated).
    const sour = find_bundled_dish("cocktail", "Amaretto Sour")!;
    const stale = { ...curated_non_alcoholic(bundled_recipe(sour)!)!, allergens: ["eggs", "tree nuts"] };
    await create_saved_recipes(storage, "alice").save("cocktail", stale, null, { bundled_id: sour.id });
    const saved_version = (await create_saved_recipes(storage, "alice").list()).find((s) => s.recipe.title === stale.title)!;
    expect((await saved_as_current(saved_version)).recipe.allergens).not.toContain("eggs");
    // A saved version of the dish (its own title) is shown as it was saved.
    const version = { ...old, title: "Low-Carb Gimlet" };
    expect((await saved_as_current({ ...item, recipe: version })).recipe).toBe(version);
  });
});

describe("saved photos over time", () => {
  const photos = () => {
    const files = new Set<string>();
    let n = 0;
    return {
      files,
      store: {
        keep_photo: async (_uri: string, id: string) => {
          const kept = `file:///docs/recipe-photos/${id}-${++n}.jpg`;
          files.add(kept);
          return kept;
        },
        remove_photo: (uri: string) => void files.delete(uri),
      },
    };
  };
  const other = { ...ai_recipe, title: "Taro cake" };

  it("keeps a valid photo through an app restart and a sign-out and back in", async () => {
    const storage = memory();
    const p = photos();
    await create_saved_recipes(storage, "alice", { photos: p.store }).save("meal", ai_recipe, "file:///tmp/cam.jpg", { ai: true });
    // Restart: a new store reading the same phone storage. Another account never sees it.
    const [item] = await create_saved_recipes(storage, "alice").list();
    expect(item.photo_uri).toMatch(/^file:\/\/\/docs\/recipe-photos\//);
    expect(p.files.has(item.photo_uri!)).toBe(true);
    expect(await create_saved_recipes(storage, "bob").list()).toEqual([]);
    expect((await create_saved_recipes(storage, "alice").list())[0].photo_uri).toBe(item.photo_uri);
  });

  it("a missing photo gets the library photo back once found, without a duplicate; a valid one is never changed", async () => {
    const storage = memory();
    const saved = create_saved_recipes(storage, "alice", { photos: photos().store });
    const lost = await saved.save("meal", ai_recipe, null, { ai: true }); // its kept photo is gone
    expect(saved_cover(lost, (p) => p).uri).toBeNull(); // the app's art, no crash
    expect(await saved.restore_cover(lost.id, "/images/gluten-free-cachupa.jpg")).toBe(true);
    const list = await saved.list();
    expect(list).toHaveLength(1);
    expect(saved_cover(list[0], (p) => `https://api.example${p}`).uri).toBe("https://api.example/images/gluten-free-cachupa.jpg");
    expect(list[0].recipe).toMatchObject({ title: ai_recipe.title, ingredients: ai_recipe.ingredients }); // the recipe itself is untouched
    const p = photos();
    const kept = await create_saved_recipes(storage, "alice", { photos: p.store }).save("meal", other, "file:///tmp/cam.jpg", { ai: true });
    expect(await saved.restore_cover(kept.id, "/images/other.jpg")).toBe(false);
    expect(await saved.restore_cover("no-such-id", "/images/other.jpg")).toBe(false);
  });

  it("deleting one saved recipe leaves the others' photos, and a photo still in use is never deleted", async () => {
    const storage = memory();
    const p = photos();
    const saved = create_saved_recipes(storage, "alice", { photos: p.store });
    const first = await saved.save("meal", ai_recipe, "file:///tmp/a.jpg", { ai: true });
    const second = await saved.save("meal", other, "file:///tmp/b.jpg", { ai: true });
    await saved.remove(first.id);
    expect(p.files.has(first.photo_uri!)).toBe(false);
    expect(p.files.has(second.photo_uri!)).toBe(true);
    // Two entries pointing at one file (an older list): removing one keeps the file for the other.
    const shared = second.photo_uri!;
    await storage.setItem(
      saved_storage_name("alice"),
      JSON.stringify([
        { ...second, id: "x" },
        { ...second, id: "y", recipe: ai_recipe },
      ]),
    );
    await saved.remove("x");
    expect(p.files.has(shared)).toBe(true);
  });

  it("a photo that can't be kept still saves the recipe, without a picture", async () => {
    const storage = memory();
    const failing = { keep_photo: async () => Promise.reject(new Error("disk full")), remove_photo: vi.fn() };
    const item = await create_saved_recipes(storage, "alice", { photos: failing }).save("meal", ai_recipe, "file:///tmp/cam.jpg", {
      ai: true,
    });
    expect(item.photo_uri).toBeNull();
    expect(await create_saved_recipes(storage, "alice").list()).toHaveLength(1);
  });
});
