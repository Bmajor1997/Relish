// Word-aware search, shared by Explore, the planner's recipe picker and Saved. The 2026-12-02 audit found Explore
// matched inside words: "tea" listed steaks, "ham" put Champagne Cocktail and Shamrock above dishes with ham, and
// "gin" pulled in every recipe with ginger. The picker and Saved searched the same way.
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_EXPLORE_FILTERS, explore_entries, explore_results } from "../src/recipes/exploreCatalog";
import { filter_saved } from "../src/recipes/search";
import { query_terms, search_words, terms_match, word_root } from "../src/recipes/textSearch";
import type { Recipe, SavedRecipe } from "../src/recipes/types";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));

const entries = explore_entries(null);
const search = (query: string, changes = {}) => explore_results(entries, { ...DEFAULT_EXPLORE_FILTERS, ...changes }, query);
const names = (query: string) => search(query).map((r) => r.dish.name);
const words_of = (r: { dish: { name: string }; recipe: Recipe }) =>
  search_words([r.dish.name, ...r.recipe.ingredients.map((i) => i.item)].join(" "));

describe("the reported examples", () => {
  it('"tea" finds tea, never steak', () => {
    const found = search("tea");
    expect(found.length).toBeGreaterThan(5);
    expect(found.map((r) => r.dish.name).filter((n) => /steak/i.test(n))).toEqual([]);
    for (const r of found)
      expect(
        words_of(r).some((w) => w === "tea" || w === "teas"),
        r.dish.name,
      ).toBe(true);
  });

  it('"ham" finds dishes with ham first, and never Champagne, Shamrock or a hamburger', () => {
    const found = names("ham");
    expect(found.some((n) => /champagne|shamrock|bahama/i.test(n))).toBe(false);
    expect(found.length).toBeGreaterThan(0);
    for (const r of search("ham")) expect(words_of(r), r.dish.name).toContain("ham");
  });

  it('"gin" finds gin drinks and never ginger', () => {
    const found = search("gin");
    expect(found.length).toBeGreaterThan(40);
    for (const r of found) expect(words_of(r), r.dish.name).toContain("gin");
    expect(found.map((r) => r.dish.name)).not.toContain("Ginger Scallion Hiyayakko");
    // Gin in the name comes before gin in the ingredients.
    expect(found[0].ingredient_match).toBe(false);
  });
});

describe("what still works", () => {
  it("a partial word still finds what it starts", () => {
    expect(names("marg")).toContain("Margarita");
    const chick = names("chick");
    expect(chick.some((n) => /chicken/i.test(n))).toBe(true);
    expect(chick.some((n) => /chickpea/i.test(n))).toBe(true);
    // A word that is complete elsewhere still finds a recipe when nothing has it whole.
    expect(names("negro")).toContain("Negroni");
  });

  it("exact names first, then names that start with the words, then other name matches, then ingredients", () => {
    const found = search("margarita");
    expect(found[0].dish.name).toBe("Margarita");
    const ranks = found.map((r) => r.rank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(search("old fashioned")[0].dish.name).toBe("Old Fashioned");
  });

  it("a name that starts with a partly typed query comes first (Codex, PR #152)", () => {
    expect(search("marg")[0].dish.name).toBe("Margarita");
    expect(search("old fash")[0].dish.name).toBe("Old Fashioned");
    expect(search("grand marg")[0].dish.name).toBe("Grand Margarita");
    // A partly typed word is never an exact name match: "marg" is not the name "Margarita".
    expect(search("marg")[0].rank).toBe(1);
    expect(search("margarita")[0].rank).toBe(0);
  });

  it("several words, in any order, across the name and the ingredients", () => {
    expect(names("chicken lemon").length).toBeGreaterThan(0);
    for (const r of search("chicken lemon")) {
      const w = words_of(r);
      expect(w.some((x) => x.startsWith("chicken")) && w.some((x) => x.startsWith("lemon")), r.dish.name).toBe(true);
    }
  });

  it("plurals, case, accents, apostrophes and common spellings", () => {
    expect(names("limes")).toEqual(names("lime"));
    expect(names("TOMATO").length).toBeGreaterThan(0);
    expect(names("creme de cacao")).toEqual(names("crème de cacao"));
    expect(names("widows kiss")).toContain("Widow's Kiss");
    expect(names("widow's kiss")).toContain("Widow's Kiss");
    expect(new Set(names("whisky"))).toEqual(new Set(names("whiskey")));
    expect(names("mujadara")).toEqual(["Mujaddara (Rice and Lentils with Onions)"]);
  });

  it("ingredient searches still find ingredients, and say so", () => {
    const found = search("cointreau");
    expect(found.length).toBeGreaterThan(10);
    expect(found.map((r) => r.dish.id)).toContain("margarita");
    expect(found.every((r) => r.ingredient_match)).toBe(true);
  });

  it("searches the whole library quickly", () => {
    const start = performance.now();
    for (const q of ["gin", "tea", "chicken lemon", "marg", "creme de", "x"]) search(q);
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("the shared matcher", () => {
  const texts = ["Ginger beer", "Gin and tonic", "Chickpea curry", "Steak frites", "Green tea"];
  const index = { roots: new Set(texts.flatMap((text) => search_words(text).map(word_root))) };
  const text_matches = (query: string, words: string[]) => terms_match(query_terms(query, index), words);
  it("matches whole words for a complete word, and word starts for a partial one", () => {
    expect(text_matches("gin", search_words("Ginger beer"))).toBe(false);
    expect(text_matches("gin", search_words("Gin and tonic"))).toBe(true);
    expect(text_matches("tea", search_words("Steak frites"))).toBe(false);
    expect(text_matches("tea", search_words("Green tea"))).toBe(true);
    expect(text_matches("chick", search_words("Chickpea curry"))).toBe(true);
    expect(text_matches("", search_words("anything"))).toBe(true);
  });
});

describe("Saved search", () => {
  const saved = (title: string, items: string[]): SavedRecipe => ({
    id: title,
    saved_at: "",
    kind: "cocktail",
    photo_uri: null,
    recipe: { title, description: "", ingredients: items.map((item) => ({ amount: "", unit: "", item })) } as unknown as Recipe,
  });
  const list = [saved("Moscow Mule", ["vodka", "ginger beer"]), saved("Gimlet", ["gin", "lime"]), saved("Iced Tea", ["black tea"])];
  it("is word-aware too", () => {
    expect(filter_saved(list, "gin", "all").map((s) => s.recipe.title)).toEqual(["Gimlet"]);
    expect(filter_saved(list, "ging", "all").map((s) => s.recipe.title)).toEqual(["Moscow Mule"]);
    expect(filter_saved(list, "tea", "all").map((s) => s.recipe.title)).toEqual(["Iced Tea"]);
  });
});
