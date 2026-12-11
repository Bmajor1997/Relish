import { describe, expect, it, vi } from "vitest";
import { compact_recipe_title } from "../src/recipes/compactRecipeTitle";
import { health_row_detail } from "../src/settings/healthRowDetail";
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

describe("health_row_detail", () => {
  const base = { goal_count: 0, show_calories: true, glass_fl_oz: 8 };
  it("leads with the calorie goal the Log tracks", () => {
    expect(health_row_detail({ ...base, calorie_goals: { daily: 2000, weekly: null, track: "daily" } })).toBe(
      "2,000 a day · Calories shown · 8 fl oz glass",
    );
    expect(health_row_detail({ ...base, calorie_goals: { daily: 2000, weekly: 14000, track: "weekly" } })).toBe(
      "14,000 a week · Calories shown · 8 fl oz glass",
    );
  });
  it("counts health goals only when some are picked, and hides the calorie goal with calories", () => {
    expect(health_row_detail({ ...base, calorie_goals: null })).toBe("Calories shown · 8 fl oz glass");
    expect(
      health_row_detail({
        goal_count: 2,
        show_calories: false,
        glass_fl_oz: 12,
        calorie_goals: { daily: 2000, weekly: null, track: "daily" },
      }),
    ).toBe("2 health goals · Calories hidden · 12 fl oz glass");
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
