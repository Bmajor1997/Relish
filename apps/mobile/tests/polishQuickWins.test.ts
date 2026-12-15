import { describe, expect, it, vi } from "vitest";
import { compact_recipe_title } from "../src/recipes/compactRecipeTitle";
import { search_sections } from "../src/explore/searchHelp";
import type { ExploreResult } from "../src/recipes/exploreCatalog";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));

describe("compact_recipe_title", () => {
  it("moves a trailing bracket to the card's second line, so a narrow card never breaks inside it", () => {
    expect(compact_recipe_title("Moscow Mule (non-alcoholic)")).toEqual({ name: "Moscow Mule", detail: "Non-alcoholic" });
    expect(compact_recipe_title("Ajiaco (Colombian Chicken and Potato Soup)")).toEqual({
      name: "Ajiaco",
      detail: "Colombian Chicken and Potato Soup",
    });
  });
  it("keeps other titles, and the hand-written short titles, as they were", () => {
    expect(compact_recipe_title("Gimlet")).toEqual({ name: "Gimlet", detail: null });
    expect(compact_recipe_title("Lemony Orzo with Roasted Broccoli and Walnuts")).toEqual({
      name: "Lemony Orzo",
      detail: "Broccoli & walnuts",
    });
    expect(compact_recipe_title("Salt (to taste) and pepper")).toEqual({ name: "Salt (to taste) and pepper", detail: null });
  });
});

describe("log_row_detail", () => {
  it("is one short line: the calorie goal (or that calories are hidden) and the glass size", async () => {
    const { log_row_detail } = await import("../src/settings/logRowDetail");
    expect(log_row_detail({ daily: 2000 }, true, 8)).toBe("2,000 cal · 8 fl oz");
    expect(log_row_detail(null, true, 8)).toBe("No calorie goal · 8 fl oz");
    expect(log_row_detail({ daily: 2000 }, false, 12)).toBe("Calories hidden · 12 fl oz");
  });
});

describe("search_sections", () => {
  const named = { ingredient_match: false } as ExploreResult;
  const used = { ingredient_match: true } as ExploreResult;
  it("says “Made with” when no name matches, and “Also made with” under name matches", () => {
    expect(search_sections([used], "Cointreau").map((s) => s.title)).toEqual(["Made with Cointreau"]);
    expect(search_sections([named, used], " gin ").map((s) => s.title)).toEqual(["Results for “gin”", "Also made with gin"]);
  });
});
