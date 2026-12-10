// The recipe page's glance line, the "Want it lighter?" detail and the single top notice.
import { describe, expect, it } from "vitest";
import { glance_line } from "../src/health/glance";
import { lighter_detail } from "../src/health/lighter";
import { NUTRIENT_KEYS, type NutrientValues } from "../src/recipes/nutrition";
import { recipe_notice } from "../src/recipes/recipeNotice";

const values = (v: Partial<NutrientValues>): NutrientValues =>
  Object.fromEntries(NUTRIENT_KEYS.map((k) => [k, v[k] ?? null])) as NutrientValues;

describe("glance_line", () => {
  it("names a meal's first two badges and its calories", () => {
    expect(
      glance_line({ kind: "meal", badges: ["healthy-choice", "high-protein", "fiber-rich"], calories: 480, show_calories: true }),
    ).toEqual({
      text: "Healthy choice · High protein · 480 cal",
      spoken: "Healthy choice, High protein, 480 calories",
      parts: ["Healthy choice", "High protein", "480 cal"],
    });
  });
  it("gives a drink's standard drinks, or Alcohol-free", () => {
    const drinks = { alcohol_free: false as const, value: 1.5, at_least: false };
    expect(glance_line({ kind: "cocktail", badges: [], calories: 210, drinks, show_calories: true })?.text).toBe(
      "1.5 standard drinks · 210 cal",
    );
    expect(
      glance_line({ kind: "cocktail", badges: ["alcohol-free"], calories: 90, drinks: { alcohol_free: true }, show_calories: true })?.text,
    ).toBe("Alcohol-free · 90 cal");
  });
  it("says a minimum as 'at least'", () => {
    expect(
      glance_line({
        kind: "cocktail",
        badges: [],
        calories: 70,
        drinks: { alcohol_free: true },
        show_calories: true,
        calories_at_least: true,
      }),
    ).toMatchObject({ text: "Alcohol-free · at least 70 cal", spoken: "Alcohol-free, at least 70 calories" });
  });
  it("leaves calories off when they're hidden, and has no line when nothing is known", () => {
    expect(glance_line({ kind: "meal", badges: ["high-protein"], calories: 480, show_calories: false })?.text).toBe("High protein");
    expect(glance_line({ kind: "meal", badges: [], calories: 480, show_calories: false })).toBeNull();
    expect(glance_line({ kind: "meal", badges: [], calories: null, show_calories: true })).toBeNull();
  });
});

describe("lighter_detail", () => {
  const regular = values({ calories: 610, protein_g: 30, saturated_fat_g: 10, fiber_g: 4 });
  const light = values({ calories: 420, protein_g: 30, saturated_fat_g: 4, fiber_g: 7 });
  it("says what changes, short on screen and in full aloud", () => {
    expect(lighter_detail(regular, light)).toBe("420 cal (was 610) · 3 g more fiber");
    expect(lighter_detail(regular, light, true, "calories")).toBe("420 calories (was 610) · 3 g more fiber");
    expect(lighter_detail(regular, light, false)).toBe("6 g less saturated fat · 3 g more fiber");
  });
});

describe("recipe_notice", () => {
  const none = { problem: null, busy: false, unverified_diet: null, notice: null, tap_hint: [], preferences_error: false };
  it("shows one notice, the most important first", () => {
    expect(recipe_notice(none)).toBeNull();
    const all = {
      problem: "Couldn't load.",
      busy: true,
      unverified_diet: "vegan",
      notice: "Showing the vegan version.",
      tap_hint: ["gluten-free"],
      preferences_error: true,
    };
    expect(recipe_notice(all)).toEqual({ text: "Couldn't load.", tone: "error" });
    expect(recipe_notice({ ...all, problem: null })?.text).toBe("Getting that version…");
    expect(recipe_notice({ ...all, problem: null, busy: false })?.text).toMatch(/could not be confirmed as vegan/);
    expect(recipe_notice({ ...none, notice: "Showing the vegan version.", tap_hint: ["gluten-free"] })?.text).toBe(
      "Showing the vegan version.",
    );
    expect(recipe_notice({ ...none, tap_hint: ["gluten-free", "low-carb"] })?.text).toBe(
      "For your diet, tap gluten-free or low-carb below.",
    );
    expect(recipe_notice({ ...none, preferences_error: true })?.text).toMatch(/Offline cover preferences/);
  });
});
