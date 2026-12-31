// My Recipes: the person's own recipes, typed in or read from a recipe card, kept in Saved.
import { describe, expect, it, vi } from "vitest";
import { find_bundled_dish } from "../src/recipes/bundled";
import { parse_recipe_card, parse_saved_list } from "../src/recipes/parse";
import { filter_saved } from "../src/recipes/search";
import type { Recipe } from "../src/recipes/types";
import {
  EMPTY_FORM,
  form_from_recipe,
  form_problem,
  parse_ingredient_line,
  read_other_allergens,
  recipe_from_form,
} from "../src/saved/ownRecipe";
import { saved_as_current, saved_cover } from "../src/saved/savedCover";
import { create_saved_recipes, OwnRecipeLimitError, OwnRecipeNameError, removed_storage_name } from "../src/saved/savedRecipes";

vi.mock("expo-asset", () => ({
  // eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method names
  Asset: { fromModule: () => ({ downloadAsync: async () => undefined, localUri: "file:///cache/x.jpg", uri: "asset:/x" }) },
}));

const memory = () => {
  const data = new Map<string, string>();
  return {
    data,
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};

const soup: Recipe = recipe_from_form({
  ...EMPTY_FORM,
  title: "Nana's chicken soup",
  servings: "6",
  prep_minutes: "15",
  cook_minutes: "45",
  ingredients: "2 lb chicken thighs\n8 cups chicken broth\n1 cup egg noodles\nSalt to taste",
  steps: "1. Simmer the chicken in the broth.\n2. Add the noodles and cook until tender.",
});

describe("the recipe form", () => {
  it("reads amounts and units the way people type them", () => {
    expect(parse_ingredient_line("1 1/2 cups flour")).toEqual({ amount: "1 1/2", unit: "cups", item: "flour" });
    expect(parse_ingredient_line("2 Tablespoons olive oil")).toEqual({ amount: "2", unit: "tbsp", item: "olive oil" });
    expect(parse_ingredient_line("½ tsp. salt")).toEqual({ amount: "½", unit: "tsp", item: "salt" });
    expect(parse_ingredient_line("1 ½ cups flour")).toEqual({ amount: "1½", unit: "cups", item: "flour" });
    expect(parse_ingredient_line("1½ cups flour")).toEqual({ amount: "1½", unit: "cups", item: "flour" });
    expect(parse_ingredient_line("1 ½-2 cups stock")).toEqual({ amount: "1½-2", unit: "cups", item: "stock" });
    expect(parse_ingredient_line("2-3 cloves garlic, minced")).toEqual({ amount: "2-3", unit: "cloves", item: "garlic, minced" });
    expect(parse_ingredient_line("1 lb of ground beef")).toEqual({ amount: "1", unit: "lb", item: "ground beef" });
    expect(parse_ingredient_line("2 fl oz lime juice")).toEqual({ amount: "2", unit: "fl oz", item: "lime juice" });
    expect(parse_ingredient_line("3 eggs")).toEqual({ amount: "3", unit: "", item: "eggs" });
    expect(parse_ingredient_line("- Salt to taste")).toEqual({ amount: "", unit: "", item: "Salt to taste" });
  });

  it("keeps to the limits every saved recipe is read with, so a long one is never dropped", async () => {
    const many = (n: number, word: string) => Array.from({ length: n }, (_, i) => `${word} ${i + 1}`).join("\n");
    expect(form_problem({ ...EMPTY_FORM, title: "Big", ingredients: many(41, "item"), steps: "Go." })).toBe(
      "A recipe can have up to 40 ingredients.",
    );
    expect(form_problem({ ...EMPTY_FORM, title: "Big", ingredients: "x", steps: many(31, "Step") })).toBe(
      "A recipe can have up to 30 steps.",
    );
    const full = recipe_from_form({ ...EMPTY_FORM, title: "Big", ingredients: many(40, "item"), steps: many(30, "Stir") });
    const saved = create_saved_recipes(memory(), "u1");
    const entry = await saved.save_own("meal", full);
    expect((await saved.find(entry.id))?.recipe.ingredients).toHaveLength(40);
    const long_amount = recipe_from_form({ ...EMPTY_FORM, title: "Odd", ingredients: `${"1".repeat(60)} cups flour`, steps: "Go." });
    expect(long_amount.ingredients[0].amount.length).toBeLessThanOrEqual(40);
  });

  it("says what is still missing before saving", () => {
    expect(form_problem(EMPTY_FORM)).toBe("Add a name, at least one ingredient and at least one step.");
    expect(form_problem({ ...EMPTY_FORM, title: "Toast", ingredients: "bread" })).toBe("Add at least one step.");
    expect(form_problem(form_from_recipe("meal", soup))).toBeNull();
  });

  it("makes a recipe with its steps tidied and the allergens its ingredients name", () => {
    expect(soup.servings).toBe(6);
    expect(soup.prep_minutes).toBe(15);
    expect(soup.steps).toEqual(["Simmer the chicken in the broth.", "Add the noodles and cook until tender."]);
    expect(soup.allergens).toEqual(["eggs", "wheat"]);
    expect(soup.cocktail).toBeNull();
    const drink = recipe_from_form({
      ...EMPTY_FORM,
      kind: "cocktail",
      alcoholic: false,
      title: "Shirley",
      ingredients: "ginger ale",
      steps: "Pour.",
    });
    expect(drink.cocktail).toEqual({ glass: "", garnish: "", alcoholic: false, non_alcoholic_version: null });
    // A drink read from a card keeps its glass, garnish and alcohol-free version through the form.
    const card_drink: Recipe = {
      ...soup,
      title: "Old Fashioned",
      cocktail: { glass: "Rocks glass", garnish: "Orange peel", alcoholic: true, non_alcoholic_version: "Use zero-proof whiskey." },
    };
    expect(recipe_from_form(form_from_recipe("cocktail", card_drink)).cocktail).toEqual(card_drink.cocktail);
  });

  it("keeps allergens the words can't show (zander is fish) through the form, and lets the cook untick them", () => {
    const card: Recipe = { ...soup, title: "Zander stew", ingredients: [{ amount: "1", unit: "lb", item: "zander" }], allergens: ["fish"] };
    const form = form_from_recipe("meal", card);
    expect(recipe_from_form(form).allergens).toEqual(["fish"]);
    expect(recipe_from_form({ ...form, allergens: [] }).allergens).toEqual([]);
    // Ones the ingredients name are always kept, whatever is ticked.
    expect(recipe_from_form({ ...form, ingredients: "1 cup milk", allergens: [] }).allergens).toEqual(["milk"]);
    expect(recipe_from_form({ ...form, allergens: ["sesame", "not an allergen"] }).allergens).toEqual(["sesame"]);
  });

  it("reads other allergens written in, mapping other spellings of the nine and keeping up to three more", () => {
    expect(read_other_allergens("Sulfites, peanut; dairy, celery, mustard, lupin")).toEqual({
      majors: ["peanuts", "milk"],
      rest: ["sulfites", "celery", "mustard"],
    });
    const form = { ...form_from_recipe("meal", soup), other_allergens: "sulfites" };
    const recipe = recipe_from_form(form);
    expect(recipe.allergens).toEqual(["eggs", "wheat", "sulfites"]);
    expect(form_from_recipe("meal", recipe).other_allergens).toBe("sulfites");
    expect(form_from_recipe("meal", recipe).allergens).toEqual(["eggs", "wheat"]);
  });

  it("goes back into the form as it was typed", () => {
    const form = form_from_recipe("meal", soup);
    expect(form.ingredients.split("\n")[0]).toBe("2 lb chicken thighs");
    expect(recipe_from_form(form)).toEqual(soup);
  });
});

describe("My Recipes in Saved", () => {
  it("adds and edits an own recipe outside the free limit, keeps its place and photo, and remembers a rename as removed", async () => {
    const storage = memory();
    const kept: string[] = [];
    const removed: string[] = [];
    let n = 0;
    const saved = create_saved_recipes(storage, "u1", {
      new_id: () => `id${++n}`,
      photos: { keep_photo: async (uri, id) => (kept.push(uri), `file:///kept/${id}.jpg`), remove_photo: (uri) => void removed.push(uri) },
    });
    // The free plan's limit (3) is for recipes from Relish; three are already saved.
    for (const title of ["A", "B", "C"]) await saved.save("meal", { ...soup, title }, null, { limit: 3 });
    const mine = await saved.save_own("meal", soup, { photo_uri: "file:///cache/photo.jpg" });
    expect(mine.mine).toBe(true);
    expect(mine.photo_uri).toBe("file:///kept/id4.jpg");
    expect((await saved.list()).length).toBe(4);
    // Own recipes added first don't use up the free limit either.
    const other = create_saved_recipes(memory(), "u2");
    for (const title of ["X", "Y", "Z"]) await other.save_own("meal", { ...soup, title });
    await expect(other.save("meal", { ...soup, title: "From Relish" }, null, { limit: 3 })).resolves.toBeTruthy();

    const renamed = await saved.save_own("meal", { ...soup, title: "Nana's soup" }, { id: mine.id });
    expect(renamed.id).toBe(mine.id);
    expect(renamed.saved_at).toBe(mine.saved_at);
    expect(renamed.photo_uri).toBe(mine.photo_uri);
    expect((await saved.list()).filter((s) => s.mine).map((s) => s.recipe.title)).toEqual(["Nana's soup"]);
    const gone = JSON.parse(storage.data.get(removed_storage_name("u1")) ?? "[]") as { key: string }[];
    expect(gone.map((r) => r.key)).toContain("nana's chicken soup");

    // A new photo is kept in a file of its own before the old one goes.
    const changed = await saved.save_own("meal", { ...soup, title: "Nana's soup" }, { id: mine.id, photo_uri: "file:///cache/new.jpg" });
    expect(changed.photo_uri).toBe("file:///kept/id4-id5.jpg");
    expect(removed).toEqual(["file:///kept/id4.jpg"]);
    await saved.save_own("meal", { ...soup, title: "Nana's soup" }, { id: mine.id, photo_uri: null });
    expect((await saved.find(mine.id))?.photo_uri).toBeNull();
    expect(removed).toEqual(["file:///kept/id4.jpg", "file:///kept/id4-id5.jpg"]);
  });

  it("lets a free account add 3 of its own recipes, still change them, and add more with Premium", async () => {
    const saved = create_saved_recipes(memory(), "u1");
    const added = [];
    for (const title of ["One", "Two", "Three"]) added.push(await saved.save_own("meal", { ...soup, title }, { limit: 3 }));
    // Relish recipes have their own limit, so a saved one doesn't use up an own-recipe slot.
    await saved.save("meal", { ...soup, title: "From Relish" }, null, { limit: 3 });
    await expect(saved.save_own("meal", { ...soup, title: "Four" }, { limit: 3 })).rejects.toBeInstanceOf(OwnRecipeLimitError);
    await expect(saved.save_own("meal", { ...soup, title: "Three, renamed" }, { id: added[2].id, limit: 3 })).resolves.toBeTruthy();
    await expect(saved.save_own("meal", { ...soup, title: "Four" })).resolves.toBeTruthy();
    expect((await saved.list()).filter((s) => s.mine)).toHaveLength(4);
  });

  it("never lets two saved recipes share a name, either way round", async () => {
    const saved = create_saved_recipes(memory(), "u1");
    await saved.save("meal", { ...soup, title: "Paella" });
    await expect(saved.save_own("meal", { ...soup, title: "paella" })).rejects.toBeInstanceOf(OwnRecipeNameError);
    await saved.save_own("meal", { ...soup, title: "gumbo" });
    await expect(saved.save("meal", { ...soup, title: "Gumbo" })).rejects.toBeInstanceOf(OwnRecipeNameError);
    expect((await saved.list()).filter((s) => s.recipe.title.toLowerCase() === "gumbo").map((s) => s.mine)).toEqual([true]);
  });

  it("is kept through the phone's storage, filtered as My Recipes, and never takes a Relish dish's photo", async () => {
    const dish = find_bundled_dish("meal", "Paella")!;
    expect(dish).toBeTruthy();
    const saved = create_saved_recipes(memory(), "u1");
    const own = await saved.save_own("meal", { ...soup, title: dish.name });
    const [back] = parse_saved_list(JSON.parse(JSON.stringify([own])));
    expect(back.mine).toBe(true);
    expect(filter_saved([back, { ...back, id: "x", mine: undefined }], "", "mine").map((s) => s.id)).toEqual([own.id]);
    expect(saved_cover(back, () => null)).toEqual({ source: null, uri: null, fallback_uri: null });
    const current = await saved_as_current(back);
    expect(current.mine).toBe(true);
    expect(current.bundledId).toBeUndefined();
    expect(current.recipe).toEqual(back.recipe);
  });
});

describe("a recipe card read by the server", () => {
  it("is checked again on the phone", () => {
    expect(parse_recipe_card({ kind: "not_recipe", reason: "unusable", free_photos_left: 2 })).toEqual({
      kind: "not_recipe",
      reason: "unusable",
      free_photos_left: 2,
    });
    expect(parse_recipe_card({ kind: "not_recipe", reason: "unusable" }).free_photos_left).toBeNull();
    const card = parse_recipe_card({ kind: "recipe", dish_kind: "meal", recipe: soup });
    expect(card.kind === "recipe" && card.recipe.title).toBe("Nana's chicken soup");
    expect(() => parse_recipe_card({ kind: "recipe", dish_kind: "dessert", recipe: soup })).toThrow();
  });
});

describe("own recipes elsewhere", () => {
  it("writes the serving line with a glass, a garnish or both", async () => {
    const { serve_line } = await import("../src/recipes/format");
    expect(serve_line({ glass: "Rocks glass", garnish: "Orange peel" })).toBe("Serve in a rocks glass, garnished with orange peel.");
    expect(serve_line({ glass: "", garnish: "Orange peel" })).toBe("Garnish with orange peel.");
    expect(serve_line({ glass: "Coupe", garnish: "" })).toBe("Serve in a coupe.");
  });

  it("keeps a logged own recipe marked as theirs, so it reopens as theirs", async () => {
    const { log_entry_for } = await import("../src/log/logEntry");
    const entry = log_entry_for("meal", soup, { diet: null, amount: 1, at: "2026-12-06T12:00", saved_id: "own1", mine: true });
    expect(entry.mine).toBe(true);
    const set_current = vi.fn();
    vi.doMock("expo-router", () => ({ router: { push: vi.fn() } }));
    const { open_logged_recipe } = await import("../src/log/openLogged");
    await open_logged_recipe({ ...entry, id: "e1" }, set_current);
    expect(set_current.mock.calls[0][0]).toMatchObject({ mine: true, recipe: soup });
  });
});

describe("own recipes in the meal plan", () => {
  it("keeps a planned own recipe theirs, and reopens it as theirs after it leaves Saved", async () => {
    const { saved_candidates, open_candidate } = await import("../src/planner/candidates");
    const [candidate] = saved_candidates([{ id: "own1", kind: "meal", recipe: soup, photo_uri: null, saved_at: "x", mine: true }]);
    expect(candidate.mine).toBe(true);
    const set_current = vi.fn();
    vi.doMock("expo-router", () => ({ router: { push: vi.fn() } }));
    await open_candidate({ ...candidate, bundled_id: "paella" }, [], set_current);
    expect(set_current.mock.calls[0][0]).toMatchObject({ mine: true, recipe: soup, savedId: null });
    expect(set_current.mock.calls[0][0].bundledId).toBeUndefined();
    expect(set_current.mock.calls[0][0].coverDishId).toBeUndefined();
  });
});

describe("the meal plan store", () => {
  it("remembers that a planned recipe is the person's own", async () => {
    const { create_meal_plan } = await import("../src/planner/mealPlan");
    const storage = memory();
    // The plan only accepts days near today, so the test brings its own today.
    const now = () => new Date(2026, 11, 7, 12);
    const plan = create_meal_plan(storage, "u1", { now });
    await plan.add({ day: "2026-12-07", meal: "dinner" }, { kind: "meal", recipe: soup, saved_id: "own1", mine: true });
    const again = create_meal_plan(storage, "u1", { now });
    expect((await again.list())[0].mine).toBe(true);
  });
});
