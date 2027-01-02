// Tonight's pick finds drinks the pantry can make from the names people write, not the exact words of a recipe.
import { describe, expect, it, vi } from "vitest";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { ALL_PAIRINGS, tonights_pick } = await import("../src/recipes/shelves");
const { bundled_recipe } = await import("../src/recipes/bundled");
const { curated_non_alcoholic } = await import("../src/recipes/curatedVersions");
const { can_make, drink_needs, everyday_name, MOCKTAIL_NEEDS } = await import("../src/health/pantryDrinks");
const { tonights_pick_for } = await import("../src/health/tonight");
const { suggest_alcohol_free } = await import("../src/health/pairing");

const week = Array.from({ length: 7 }, (_, i) => 21000 + i);
const mocktail_night = week.find((d) => suggest_alcohol_free(d, []))!;
const cocktail_night = week.find((d) => !suggest_alcohol_free(d, []))!;
const recipe_of = (id: string) => bundled_recipe(ALL_PAIRINGS.find((p) => p.drink.id === id)!.drink)!;
const makes = (id: string, pantry: string[]) => can_make(drink_needs(recipe_of(id)), pantry);

// What someone who has everything for the drink would write in their pantry.
const PLAIN: Record<string, string[]> = {
  margarita: ["Tequila", "Limes", "Triple sec", "Agave"],
  negroni: ["Gin", "Campari", "Sweet vermouth"],
  "gin-and-tonic": ["Gin", "Tonic water"],
  "aperol-spritz": ["Prosecco", "Aperol", "Club soda"],
  "old-fashioned": ["Bourbon", "Simple syrup", "Angostura bitters", "Orange bitters"],
  "french-75": ["Gin", "Lemons", "Sugar", "Champagne"],
  mojito: ["White rum", "Lime juice", "Sugar", "Mint", "Soda water"],
  boulevardier: ["Whiskey", "Campari", "Sweet vermouth"],
  "whiskey-sour": ["Bourbon", "Lemon juice", "Simple syrup", "Bitters"],
  "tom-collins": ["Gin", "Lemons", "Sugar", "Sparkling water"],
  paloma: ["Tequila", "Lime", "Grapefruit soda"],
  "mexican-firing-squad": ["Tequila", "Limes", "Grenadine", "Bitters", "Club soda"],
  "moscow-mule": ["Vodka", "Lime juice", "Ginger beer"],
  gimlet: ["Gin", "Lime juice", "Simple syrup"],
  "japanese-cocktail": ["Brandy", "Orgeat", "Angostura bitters"],
  americano: ["Campari", "Vermouth", "Soda water"],
  hurricane: ["Light rum", "Dark rum", "Passion fruit juice", "Orange juice", "Limes", "Simple syrup", "Grenadine"],
  "mint-julep": ["Bourbon", "Sugar", "Fresh mint"],
  caipiroska: ["Vodka", "Limes", "Sugar"],
  "pisco-sour": ["Pisco", "Limes", "Simple syrup", "Eggs", "Bitters"],
  "dark-n-stormy": ["Dark rum", "Ginger beer"],
  mimosa: ["Prosecco", "Orange juice"],
  martini: ["Gin", "Dry vermouth"],
  bamboo: ["Dry sherry", "Dry vermouth", "Orange bitters", "Angostura bitters"],
  daiquiri: ["Rum", "Limes", "Sugar"],
  sidecar: ["Cognac", "Cointreau", "Lemons"],
  "salty-dog": ["Vodka", "Grapefruit juice"],
  "tommy-s-margarita": ["Tequila", "Limes", "Agave syrup"],
  "bloody-mary": ["Vodka", "Tomato juice", "Lemons", "Worcestershire sauce", "Tabasco", "Horseradish"],
  sazerac: ["Rye", "Sugar", "Peychaud's bitters", "Absinthe"],
};

describe("a cocktail from the pantry", () => {
  it("is found from the plain names of what it needs, for every drink Tonight's pick has", () => {
    expect(new Set(Object.keys(PLAIN))).toEqual(new Set(ALL_PAIRINGS.map((p) => p.drink.id)));
    for (const [id, pantry] of Object.entries(PLAIN)) {
      expect(makes(id, pantry), id).toBe(true);
      // Nothing is claimed with any one of them missing.
      for (const gone of pantry)
        expect(
          makes(
            id,
            pantry.filter((name) => name !== gone),
          ),
          `${id} without ${gone}`,
        ).toBe(false);
      expect(tonights_pick_for(cocktail_night, [], pantry).pantry_drink, id).toBeDefined();
    }
  });
  it("doesn't mistake a food or an alcohol-free bottle for a spirit", () => {
    expect(["Vodka sauce", "Lemon pepper", "Alcohol-free gin", "Ginger"].map(everyday_name)).toEqual([
      "vodka sauce",
      "lemon pepper",
      "alcohol-free gin",
      "ginger",
    ]);
    expect(makes("gin-and-tonic", ["Alcohol-free gin", "Tonic water"])).toBe(false);
    const food = ["Spinach", "Chicken breast", "Eggs", "Milk", "Vodka sauce", "Lemon pepper"];
    for (const day of week) expect(tonights_pick_for(day, [], food)).toBe(tonights_pick(day));
  });
});

describe("a mocktail from the pantry", () => {
  it("has what it needs written down for every drink with an alcohol-free version", () => {
    for (const { drink } of ALL_PAIRINGS) {
      const version = curated_non_alcoholic(bundled_recipe(drink)!);
      if (!version) continue;
      expect(version.ingredients.length > 0 || !!MOCKTAIL_NEEDS[drink.id], drink.id).toBe(true);
    }
  });
  it("needs only things its own recipe names", () => {
    // A word of the sentence for each name: "syrup" is simple syrup here, and "soda" soda water.
    const WORD: Record<string, RegExp> = {
      "simple syrup": /syrup/,
      "soda water": /soda|sparkling water/,
      "lemon-lime soda": /lemon-lime soda|lime soda/,
      "alcohol-free sweet vermouth": /alcohol-free red vermouth/,
      "alcohol-free bitter aperitivo": /non-alcoholic (?:orange )?bitter aperitivo/,
      "passion fruit juice": /passion fruit/,
      "black tea": /black tea|iced tea/,
      "tonic water": /tonic/,
    };
    for (const [id, needs] of Object.entries(MOCKTAIL_NEEDS)) {
      const sentence = curated_non_alcoholic(recipe_of(id))!.steps.join(" ").toLowerCase();
      for (const name of needs.flat()) expect(sentence, `${id}: ${name}`).toMatch(WORD[name] ?? new RegExp(name.replace(/ juice$/, "")));
    }
  });
  it("needs everything its recipe carries over from the original", () => {
    let checked = 0;
    for (const [id, needs] of Object.entries(MOCKTAIL_NEEDS)) {
      const version = curated_non_alcoholic(recipe_of(id))!;
      const carried = /^From the original, without the alcohol: (.+)\.$/.exec(version.steps[1] ?? "")?.[1].split("; ") ?? [];
      const items = carried.map((text) => ({ amount: "", unit: "", item: text.replace(/^[\d\s/½¼¾]+(?:oz|tbsp|tsp)?\s*/, "") }));
      const names = needs.flat();
      for (const [name] of drink_needs({ ...version, ingredients: items })) {
        checked += 1;
        expect(names, `${id}: ${name}`).toContain(name === "mint leaves" ? "mint" : name);
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
  it("is suggested on a mocktail night from plain names, and never has alcohol", () => {
    const pick = tonights_pick_for(mocktail_night, [], ["Orange juice", "Club soda"]);
    expect(pick.drink.id).toBe("mimosa");
    expect(pick.pantry_drink?.recipe.cocktail?.alcoholic).toBe(false);
    for (const [id, needs] of Object.entries(MOCKTAIL_NEEDS)) {
      const pantry = needs.map(([name]) => name);
      const found = tonights_pick_for(mocktail_night, [], pantry).pantry_drink;
      expect(found?.recipe.cocktail?.alcoholic, id).toBe(false);
    }
  });
});
