// Tonight's pick with health goals: no goals keeps the day's own pairing; goals may choose one of the next two.
import { describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { ALL_PAIRINGS, tonights_pick } = await import("../src/recipes/shelves");
const { pairing_score, pick_with_goals, tonights_drink, tonights_pick_for } = await import("../src/health/tonight");
const { bundled_recipe } = await import("../src/recipes/bundled");
const { curated_non_alcoholic } = await import("../src/recipes/curatedVersions");
const { always_on_hand } = await import("../src/planner/ingredientNames");
const { suggest_alcohol_free } = await import("../src/health/pairing");

describe("Tonight's pick", () => {
  it("is unchanged with no goals", () => {
    for (let day = 20000; day < 20060; day++) expect(tonights_pick_for(day, [])).toBe(tonights_pick(day));
  });
  it("chooses the best match among the day's pairing and the next two, the earliest on a tie", () => {
    const pairings = ALL_PAIRINGS.slice(0, 5);
    expect(pick_with_goals(0, () => 0, pairings)).toBe(pairings[0]);
    expect(pick_with_goals(0, (p) => (p === pairings[2] ? 1 : 0), pairings)).toBe(pairings[2]);
    expect(pick_with_goals(0, (p) => (p === pairings[3] ? 1 : 0), pairings)).toBe(pairings[0]);
    for (let day = 20000; day < 20030; day++) {
      const pick = tonights_pick_for(day, ["more-protein"]);
      expect(pairing_score(pick, ["more-protein"])).toBeGreaterThanOrEqual(pairing_score(tonights_pick(day), ["more-protein"]));
    }
  });
  it("suggests the alcohol-free version of the drink on the alcohol-free nights", () => {
    const pairing = ALL_PAIRINGS.find((p) => bundled_recipe(p.drink)?.cocktail?.non_alcoholic_version)!;
    const drink = bundled_recipe(pairing.drink)!;
    const night = Array.from({ length: 7 }, (_, i) => 21000 + i).find((d) => suggest_alcohol_free(d, []))!;
    const other = Array.from({ length: 7 }, (_, i) => 21000 + i).find((d) => !suggest_alcohol_free(d, []))!;
    expect(tonights_drink(drink, pairing.drink.id, night, []).lighter).toBe("alcohol-free");
    expect(tonights_drink(drink, pairing.drink.id, night, []).recipe.cocktail?.alcoholic).toBe(false);
    expect(tonights_drink(drink, pairing.drink.id, other, [])).toEqual({ recipe: drink, lighter: null });
  });
});

describe("pantry-first Tonight's pick", () => {
  it("uses a makeable alcohol-free recipe on alcohol-free nights", () => {
    const day = Array.from({ length: 7 }, (_, i) => 21000 + i).find((d) => suggest_alcohol_free(d, []))!;
    const mocktail = ALL_PAIRINGS.map(({ drink }) => {
      const recipe = bundled_recipe(drink);
      return recipe ? curated_non_alcoholic(recipe) : null;
    }).find((recipe) => recipe?.ingredients.some(({ item }) => !always_on_hand(item)))!;
    expect(mocktail).toBeDefined();
    const pantry = mocktail.ingredients.map(({ item }) => item).filter((item) => !always_on_hand(item));

    const pick = tonights_pick_for(day, [], pantry);
    expect(pick.pantry_drink?.recipe.cocktail?.alcoholic).toBe(false);
  });

  it("uses a pantry cocktail when its ingredients are on hand on a cocktail night", () => {
    const day = Array.from({ length: 7 }, (_, i) => 21000 + i).find((d) => !suggest_alcohol_free(d, []))!;
    const pairing = ALL_PAIRINGS.find((p) => bundled_recipe(p.drink)?.cocktail?.alcoholic === true)!;
    const drink = bundled_recipe(pairing.drink)!;
    const pantry = drink.ingredients.map(({ item }) => item).filter((item) => !always_on_hand(item));

    expect(tonights_pick_for(day, [], pantry).pantry_drink?.recipe).toBeDefined();
  });

  it("falls back to the usual pairing when the pantry cannot make a drink", () => {
    expect(tonights_pick_for(21000, [], ["dry pasta"])).toBe(tonights_pick(21000));
  });
});
