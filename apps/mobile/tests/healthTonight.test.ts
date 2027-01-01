// Tonight's pick with health goals: no goals keeps the day's own pairing; goals may choose one of the next two.
import { describe, expect, it, vi } from "vitest";
import type { HealthGoal } from "../src/health/goals";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { ALL_PAIRINGS, local_day, tonights_pick } = await import("../src/recipes/shelves");
const { pairing_score, pick_with_goals, tonights_drink, tonights_pick_for } = await import("../src/health/tonight");
const { bundled_recipe } = await import("../src/recipes/bundled");
const { drink_for_night } = await import("../src/health/pairing");
const { EVERYDAY_DRINK_IDS, everyday_drink, is_everyday_drink } = await import("../src/recipes/everydayDrinks");
const { diet_profile } = await import("../src/recipes/diets");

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
  it("suggests the everyday drink, the cocktail or its alcohol-free version, as the night says", () => {
    const pairing = ALL_PAIRINGS.find((p) => bundled_recipe(p.drink)?.cocktail?.non_alcoholic_version)!;
    const cocktail = bundled_recipe(pairing.drink)!;
    const free = tonights_drink(pairing, cocktail, "alcohol-free");
    expect([free.version, free.recipe.cocktail?.alcoholic]).toEqual(["alcohol-free", false]);
    expect(tonights_drink(pairing, cocktail, "cocktail")).toMatchObject({ version: "cocktail", id: pairing.drink.id, recipe: cocktail });
    expect(tonights_drink(pairing, cocktail, "everyday")).toMatchObject({ version: "everyday", id: pairing.everyday.id });
  });
  it("never suggests alcohol on an alcohol-free night, even when the cocktail has no alcohol-free version", () => {
    for (const pairing of ALL_PAIRINGS) {
      const cocktail = bundled_recipe(pairing.drink)!;
      expect(tonights_drink(pairing, cocktail, "alcohol-free").recipe.cocktail?.alcoholic, pairing.drink.id).toBe(false);
      const without = { ...cocktail, cocktail: { ...cocktail.cocktail!, non_alcoholic_version: null } };
      expect(tonights_drink(pairing, without, "alcohol-free").version).toBe("everyday");
    }
  });
  it("gives a cocktail on no more than 2 nights in any 7 in a row", () => {
    for (let first = 20500; first < 20720; first++) {
      const nights = Array.from({ length: 7 }, (_, i) => first + i).map((day) => {
        const pairing = tonights_pick(day);
        return tonights_drink(pairing, bundled_recipe(pairing.drink), drink_for_night(day, [])).recipe.cocktail?.alcoholic;
      });
      expect(nights.filter((alcoholic) => alcoholic !== false)).toHaveLength(2);
    }
  });
});

describe("everyday drinks", () => {
  it("have no alcohol, no major allergens and nothing from animals, so they suit everyone", () => {
    expect(EVERYDAY_DRINK_IDS.length).toBeGreaterThanOrEqual(16);
    for (const id of EVERYDAY_DRINK_IDS) {
      const { recipe } = everyday_drink(id)!;
      expect(recipe.cocktail?.alcoholic, id).toBe(false);
      expect(recipe.allergens, id).toEqual([]);
      const { status } = diet_profile(recipe, "cocktail");
      for (const diet of ["vegetarian", "vegan", "non-alcoholic"] as const) expect(status[diet]?.status, `${id} ${diet}`).toBe("fits");
      expect(recipe.note, id).not.toMatch(/responsibly/i);
    }
  });
  it("are each paired with a meal, and known by name", () => {
    expect(new Set(ALL_PAIRINGS.map((p) => p.everyday.id))).toEqual(new Set(EVERYDAY_DRINK_IDS));
    expect([is_everyday_drink("Mint Lemonade"), is_everyday_drink("Negroni")]).toEqual([true, false]);
  });
});

describe("Tonight's pick from the pantry", () => {
  // Monday 4 January 2027: a night for an everyday drink. Friday the 8th is a cocktail night.
  const monday = local_day(new Date(2027, 0, 4, 18));
  const everyday_nights = Array.from({ length: 70 }, (_, i) => monday + i).filter((day) => drink_for_night(day, []) === "everyday");
  const pantry_of = (day: number, pantry: string[]) => {
    const pick = tonights_pick_for(day, [], pantry);
    return "pantry" in pick ? { ...pick.pantry, meal: pick.meal.id, drink: pick.everyday.id } : null;
  };
  it("chooses a meal that goes with the orange juice in the pantry, and not the same one every time", () => {
    const picks = everyday_nights.map((day) => pantry_of(day, ["Eggs", "Orange juice", "Milk"]));
    expect(picks.every((pick) => pick?.pour === "orange juice" && pick.item === "Orange juice")).toBe(true);
    expect(new Set(picks.map((pick) => pick!.meal)).size).toBeGreaterThanOrEqual(5);
  });
  it("suggests an everyday drink the pantry has the main ingredient for, with a meal paired with it", () => {
    for (const [item, drink] of [
      ["Mangoes", "mango-lime-cooler"],
      ["Mango", "mango-lime-cooler"],
      ["Fresh strawberries", "strawberry-lemonade"],
      ["2 lemons", "mint-lemonade"],
      ["Green tea bags", "iced-green-tea"],
      ["Dried hibiscus flowers", "hibiscus-iced-tea"],
    ])
      expect(pantry_of(monday, [item]), item).toMatchObject({ item, pour: null, drink });
  });
  it("lets several drinks in the pantry take turns", () => {
    const seen = everyday_nights.map((day) => pantry_of(day, ["Cola", "Apple juice", "Lemons"])?.item);
    expect(new Set(seen)).toEqual(new Set(["Cola", "Apple juice", "Lemons"]));
  });
  it("gives every drink a turn, and every meal of it, also with seven drinks in the pantry", () => {
    const pantry = ["Apple juice", "Cola", "Cranberry juice", "Ginger ale", "Grape juice", "Orange juice", "Pineapple juice"];
    for (const goals of [[], ["fewer-drinks"]] as HealthGoal[][]) {
      const nights = Array.from({ length: 140 }, (_, i) => monday + i).filter((day) => drink_for_night(day, goals) === "everyday");
      const first_round = nights.slice(0, 7).map((day) => tonights_pick_for(day, [], pantry));
      if (!goals.length) expect(new Set(first_round.map((pick) => ("pantry" in pick ? pick.pantry.item : "")))).toEqual(new Set(pantry));
      const seen = new Set(nights.map((day) => (tonights_pick_for(day, goals, pantry) as { pantry: { item: string } }).pantry.item));
      expect(seen).toEqual(new Set(pantry));
    }
    const juice_meals = everyday_nights.map((day) => tonights_pick_for(day, [], ["Orange juice"]).meal.id);
    expect(new Set(juice_meals).size).toBe(6);
  });
  it("leaves the pick alone with nothing to drink in the pantry, and on cocktail nights", () => {
    const nothing = [
      "Milk",
      "Chicken breast",
      "spinach",
      "Lemon pepper",
      "Orange juice concentrate",
      "Hard lemonade",
      "Dried mango",
      "Ginger beer mix",
    ];
    for (const day of everyday_nights) expect(tonights_pick_for(day, [], nothing)).toBe(tonights_pick(day));
    expect(tonights_pick_for(monday + 4, [], ["Orange juice"])).toBe(tonights_pick(monday + 4));
  });
  it("only names meals that Tonight's pick has", async () => {
    const { pantry_choices } = await import("../src/health/pantryDrinks");
    for (const drink of [
      "orange juice",
      "apple juice",
      "cranberry juice",
      "grape juice",
      "pineapple juice",
      "mango nectar",
      "pomegranate juice",
      "lemonade",
      "iced tea",
      "ginger ale",
      "ginger beer",
      "root beer",
      "Coke",
      "Sprite",
      "orange soda",
      "coconut water",
      "seltzer",
    ]) {
      const choices = pantry_choices([drink]);
      expect(choices, drink).toHaveLength(1);
      expect(choices[0].length, drink).toBeGreaterThanOrEqual(4);
    }
  });
});
