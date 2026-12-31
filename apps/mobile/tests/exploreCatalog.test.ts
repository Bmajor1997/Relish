import { expect, it, vi } from "vitest";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import {
  DEFAULT_EXPLORE_FILTERS,
  explore_entries,
  explore_results,
  filters_for_collection,
  filters_for_kind,
  recipe_minutes,
  recipe_spirits,
  search_text,
  type ExploreEntry,
  type ExploreFilters,
} from "../src/recipes/exploreCatalog";
import { SHELVES } from "../src/recipes/shelves";
import { search_words } from "../src/recipes/textSearch";
import type { Recipe } from "../src/recipes/types";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const regular = explore_entries(null);
const filter = (changes: Partial<ExploreFilters>, query = "", entries = regular) =>
  explore_results(entries, { ...DEFAULT_EXPLORE_FILTERS, ...changes }, query);
const ids = (entries: ExploreEntry[]) => entries.map((entry) => entry.dish.id);
const recipe = (extra: Partial<Recipe> = {}): Recipe => ({
  title: "Test",
  description: "",
  servings: 1,
  prep_minutes: 5,
  cook_minutes: 0,
  ingredients: [],
  steps: [],
  allergens: [],
  cocktail: null,
  note: "",
  ...extra,
});
const fixture = (id: string, name: string, ingredients: string, minutes: number | null, aliases: string[] = []): ExploreEntry => ({
  dish: { id, name, kind: "meal", aliases, source: 1 },
  recipe: recipe(),
  version: null,
  minutes,
  healthy: false,
  veggie: false,
  vegetarian: false,
  vegan: false,
  spirits: [],
  names: [name, ...aliases].map(search_text),
  ingredients: search_text(ingredients),
  name_words: [name, ...aliases].map(search_words),
  ingredient_words: search_words(ingredients),
});

it("preserves catalog records and filters by kind", () => {
  expect(ids(regular).sort()).toEqual(COLLECTION.map((dish) => dish.id).sort());
  for (const kind of ["meal", "cocktail"] as const) {
    const expected = COLLECTION.filter((dish) => dish.kind === kind).map((dish) => dish.id);
    expect(ids(filter({ kind })).sort()).toEqual(expected.sort());
  }
});

it("uses total elapsed time, includes 30 minutes, and sorts unknown times last", () => {
  expect(recipe_minutes(recipe({ prep_minutes: 5, cook_minutes: 10, wait_minutes: 60 }))).toBe(75);
  expect(recipe_minutes(recipe({ prep_minutes: NaN }))).toBeNull();
  expect(recipe_minutes(recipe({ cook_minutes: -1 }))).toBeNull();
  const entries = [fixture("slow", "A", "", 75), fixture("fast", "B", "", 30), fixture("unknown", "C", "", null)];
  expect(ids(filter({ quick: true }, "", entries))).toEqual(["fast"]);
  expect(ids(filter({ sort: "quickest" }, "", entries))).toEqual(["fast", "slow", "unknown"]);
  expect(ids(filter({ quick: true }))).not.toContain("coq-au-vin");
});

it("filters Plant-packed and diets against the version that opens", () => {
  expect(ids(filter({ plant: true }))).toContain("chana-masala");
  expect(ids(filter({ plant: true }))).not.toContain("old-fashioned");
  expect(ids(filter({ diet: "vegan" }))).not.toContain("ropa-vieja");
  expect(ids(filter({ diet: "vegetarian" }))).not.toContain("chicken-parmesan");
  const vegan = explore_entries("vegan");
  expect(ids(filter({ plant: true }, "", vegan))).toContain("ropa-vieja");
  // Its unqualified white wine still needs a brand check; an authored version is not a blanket diet guarantee.
  expect(ids(filter({ diet: "vegan" }, "", vegan))).not.toContain("ropa-vieja");
  expect(ids(filter({ diet: "vegan" }, "", vegan))).toContain("chana-masala");
  const opened = vegan.find((e) => e.dish.id === "ropa-vieja")!;
  expect(opened.version).toBe("vegan");
  expect(opened.ingredients).not.toContain("flank");
});

it("indexes the opening cocktail version and retains regular ingredients when already vegetarian", () => {
  const vegan = explore_entries("vegan");
  const sour = vegan.find((entry) => entry.dish.id === "amaretto-sour")!;
  expect(sour.version).toBe("vegan");
  expect(sour.names).toContain("vegan amaretto sour");
  expect(sour.healthy).toBe(false);
  expect(sour.veggie).toBe(false);
  expect(ids(filter({ kind: "cocktail" }, "aquafaba", vegan))).toContain("amaretto-sour");
  expect(ids(filter({ kind: "cocktail" }, "egg white", vegan))).not.toContain("amaretto-sour");
  expect(ids(filter({ kind: "cocktail" }, "egg white"))).toContain("amaretto-sour");
  expect(ids(filter({ kind: "cocktail" }, "aquafaba"))).not.toContain("amaretto-sour");
  const vegetarian = explore_entries("vegetarian");
  expect(vegetarian.find((entry) => entry.dish.id === "amaretto-sour")!.version).toBeNull();
  expect(ids(filter({ kind: "cocktail" }, "egg white", vegetarian))).toContain("amaretto-sour");
});

it("matches listed spirits without treating substitutes, extracts or bitters as spirits", () => {
  const ingredients = ["London dry gin", "white rum", "whiskey bitters", "non-alcoholic tequila", "brandy extract"].map((item) => ({
    item,
    amount: "1",
    unit: "oz",
  }));
  expect(recipe_spirits(recipe({ ingredients }))).toEqual(["Gin", "Rum"]);
  expect(ids(filter({ kind: "cocktail", spirit: "Gin" }))).toContain("negroni");
  expect(ids(filter({ kind: "cocktail", spirit: "Gin" }))).not.toContain("margarita");
  expect(recipe_spirits(recipe({ ingredients: [{ item: "red wine", amount: "1", unit: "cup" }] }))).toEqual(["Other"]);
});

it("distinguishes alcohol-free recipes from alcoholic drinks with an adaptation", () => {
  const drink = fixture("drink", "Drink", "gin", 5);
  drink.dish.kind = "cocktail";
  drink.recipe = recipe({ cocktail: { alcoholic: true, glass: "glass", garnish: "", non_alcoholic_version: "Use tonic." } });
  const free = {
    ...drink,
    dish: { ...drink.dish, id: "free" },
    recipe: recipe({ cocktail: { ...drink.recipe.cocktail!, alcoholic: false } }),
  };
  expect(ids(filter({ alcohol: "alcohol-free" }, "", [drink, free]))).toEqual(["free"]);
  expect(ids(filter({ alcohol: "adaptable" }, "", [drink, free]))).toEqual(["drink"]);
  expect(ids(filter({ alcohol: "alcoholic" }, "", [drink, free]))).toEqual(["drink"]);
});

it("exposes collections and resets incompatible filters on kind/collection changes", () => {
  for (const collection of ["quick", "brunch", "healthy-choices", "classics"] as const) {
    const results = filter({ collection });
    expect(results.length, collection).toBeGreaterThan(0);
    if (collection === "brunch" || collection === "classics")
      expect(ids(results).sort()).toEqual(SHELVES[collection].dishes.map((d) => d.id).sort());
  }
  const narrowed = {
    ...DEFAULT_EXPLORE_FILTERS,
    kind: "meal" as const,
    quick: true,
    plant: true,
    diet: "vegan" as const,
    collection: "quick" as const,
    sort: "quickest" as const,
  };
  expect(filters_for_kind(narrowed, "cocktail")).toEqual({
    ...DEFAULT_EXPLORE_FILTERS,
    kind: "cocktail",
    sort: "quickest",
    diet_aside: "vegan",
  });
  // The diet is not claimed for drinks, and comes back with Meals.
  const back = filters_for_kind(filters_for_kind(narrowed, "cocktail"), "meal");
  expect(back).toMatchObject({ kind: "meal", diet: "vegan" });
  expect(back.diet_aside).toBeUndefined();
  expect(filters_for_kind(DEFAULT_EXPLORE_FILTERS, "meal").diet).toBeNull();
  expect(filters_for_collection(narrowed, "classics")).toEqual({
    ...DEFAULT_EXPLORE_FILTERS,
    kind: "cocktail",
    collection: "classics",
    sort: "quickest",
  });
});

it("finds Cointreau in ingredients and identifies ingredient matches", () => {
  const results = filter({}, "Cointreau");
  expect(results).toHaveLength(17);
  expect(ids(results)).toContain("margarita");
  expect(results.every((entry) => entry.ingredient_match)).toBe(true);
});

it("ranks names and aliases before ingredients; Quickest sorts within relevance groups", () => {
  const entries = [
    fixture("ingredient", "A Margarita", "Cointreau", 1),
    fixture("partial", "Orange Cointreau Sour", "", 2),
    fixture("prefix", "Cointreau Sour", "", 3),
    fixture("alias", "Z drink", "", 4, ["Cointreau"]),
    fixture("exact", "Cointreau", "", 5),
  ];
  expect(ids(filter({}, "cointreau", entries))).toEqual(["exact", "alias", "prefix", "partial", "ingredient"]);
  expect(ids(filter({ sort: "quickest" }, "cointreau", entries))).toEqual(["alias", "exact", "prefix", "partial", "ingredient"]);
});

it("normalizes accents and punctuation and supports mixed name/ingredient queries", () => {
  expect(search_text(" Crème-de-Menthe! ")).toBe("creme de menthe");
  const entries = [fixture("one", "Crème soup", "white beans", 10)];
  expect(ids(filter({}, "creme beans", entries))).toEqual(["one"]);
  expect(filter({}, "unfindable", entries)).toEqual([]);
});
