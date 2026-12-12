import { expect, it, vi } from "vitest";
import { compare_recommended, DEFAULT_EXPLORE_FILTERS, explore_entries, explore_results } from "../src/recipes/exploreCatalog";
import {
  active_filter_count,
  create_recent_searches,
  search_sections,
  search_suggestions,
  spelling_suggestions,
} from "../src/explore/searchHelp";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const entries = explore_entries(null);
it("orders recommendations by curated photo, collection count, aggregate rating, name and stable id", () => {
  const base = { id: "a", name: "Alpha", curated_cover: true, collections: 2, rating: 4 };
  for (const other of [
    { ...base, curated_cover: false, collections: 9, rating: 5 },
    { ...base, collections: 1, rating: 5 },
    { ...base, rating: 3 },
    { ...base, name: "Beta" },
    { ...base, id: "b" },
  ])
    expect(compare_recommended(base, other)).toBeLessThan(0);
  expect(compare_recommended(base, { ...base })).toBe(0);
  const recommended = () => explore_results(entries, DEFAULT_EXPLORE_FILTERS, "").map((entry) => entry.dish.id);
  expect(recommended()).toEqual(recommended());
});
it("keeps existing relevance inside two nonempty search groups", () => {
  const results = explore_results(entries, DEFAULT_EXPLORE_FILTERS, "chicken");
  const sections = search_sections(results, "chicken");
  expect(sections.map((section) => section.title)).toEqual(["Results for “chicken”", "Also made with chicken"]);
  expect(sections.flatMap((section) => section.entries)).toEqual(results);
  expect(search_sections(explore_results(entries, DEFAULT_EXPLORE_FILTERS, "Cointreau"), "Cointreau")).toHaveLength(1);
  expect(search_sections([], "nothing")).toEqual([]);
});
it("counts combined time once, refinements and changed sort, and supports every data-backed diet", () => {
  expect(active_filter_count(DEFAULT_EXPLORE_FILTERS)).toBe(0);
  expect(active_filter_count({ ...DEFAULT_EXPLORE_FILTERS, quick: true, max_minutes: 30, plant: true })).toBe(2);
  expect(active_filter_count({ ...DEFAULT_EXPLORE_FILTERS, sort: "quickest" })).toBe(1);
  const fast = explore_results(entries, { ...DEFAULT_EXPLORE_FILTERS, max_minutes: 15 }, "");
  expect(fast.length).toBeGreaterThan(0);
  expect(fast.every((entry) => entry.minutes !== null && entry.minutes <= 15)).toBe(true);
  expect(fast.some((entry) => entry.dish.kind === "cocktail")).toBe(true);
  for (const diet of ["vegetarian", "vegan", "gluten-free", "dairy-free", "nut-free"] as const) {
    const results = explore_results(entries, { ...DEFAULT_EXPLORE_FILTERS, diet }, "");
    expect(results.length, diet).toBeGreaterThan(0);
    expect(
      results.every((entry) => entry.dish.kind === "meal" && entry.fits?.includes(diet)),
      diet,
    ).toBe(true);
  }
});
it("suggests dish names before ingredients, deduplicates and caps at six", () => {
  const suggestions = search_suggestions(entries, "chicken");
  expect(suggestions).toHaveLength(6);
  expect(suggestions.every((name) => entries.some((entry) => entry.dish.name === name))).toBe(true);
  const ingredients = search_suggestions(entries, "Cointreau");
  expect(ingredients.length).toBeGreaterThan(0);
  expect(search_suggestions(entries, "")).toEqual([]);
  expect(new Set(ingredients).size).toBe(ingredients.length);
});
it("finds spelling alternatives from names and ingredients, without changing matching", () => {
  expect(explore_results(entries, DEFAULT_EXPLORE_FILTERS, "chiken")).toEqual([]);
  expect(spelling_suggestions(entries, "chiken")).toContain("chicken");
  expect(spelling_suggestions(entries, "tequlia")).toContain("tequila");
  expect(spelling_suggestions(entries, "xy")).toEqual([]);
});
it("persists recent searches, serializes concurrent writes, deduplicates, caps at eight and clears", async () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async () => {},
  };
  const recent = create_recent_searches(storage, (query) => query.startsWith("search "));
  await Promise.all(Array.from({ length: 10 }, (_, index) => recent.add(`search ${index}`)));
  expect(await recent.list()).toEqual([9, 8, 7, 6, 5, 4, 3, 2].map((index) => `search ${index}`));
  await recent.add(" SEARCH 5 ");
  expect((await recent.list())[0]).toBe("search 5");
  expect(await create_recent_searches(storage, (query) => query.startsWith("search ")).list()).toHaveLength(8);
  await recent.clear();
  expect(await recent.list()).toEqual([]);
});

it("cleans legacy recent searches and skips unrun junk that matches no recipe or ingredient", async () => {
  let raw = JSON.stringify(["m", "mojitoan", " MOJITO ", "mojito", "garlic"]);
  const storage = {
    getItem: async () => raw,
    setItem: async (_key: string, value: string) => {
      raw = value;
    },
    removeItem: async () => {},
  };
  const recent = create_recent_searches(storage);
  expect(await recent.list()).toEqual(["mojito", "garlic"]);
  expect(JSON.parse(raw)).toEqual(["mojito", "garlic"]);
  expect(await recent.add("nonexistentzzzz")).toEqual(["mojito", "garlic"]);
  expect(await recent.add("a")).toEqual(["mojito", "garlic"]);
});

it("keeps version-specific searches through history cleanup and changes of diet", async () => {
  const queries = ["vegetarian", "vegan"].map((diet) => {
    const versions = explore_entries(diet as "vegetarian" | "vegan");
    const entry = versions.find(
      (entry) => entry.version === diet && explore_results(entries, DEFAULT_EXPLORE_FILTERS, entry.recipe.title).length === 0,
    );
    expect(entry, diet).toBeDefined();
    const query = entry!.recipe.title.toLowerCase();
    expect(explore_results(versions, DEFAULT_EXPLORE_FILTERS, query).length).toBeGreaterThan(0);
    return query;
  });
  let raw = JSON.stringify(["m", ...queries, "mojitoan"]);
  const storage = {
    getItem: async () => raw,
    setItem: async (_key: string, value: string) => {
      raw = value;
    },
    removeItem: async () => {},
  };
  const recent = create_recent_searches(storage);
  expect(await recent.list()).toEqual(queries);
  expect(JSON.parse(raw)).toEqual(queries);
  await recent.clear();
  for (const query of queries) await recent.add(query);
  expect(await create_recent_searches(storage).list()).toEqual([...queries].reverse());
});
