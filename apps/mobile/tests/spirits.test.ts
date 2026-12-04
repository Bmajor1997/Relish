// One list of base spirits for Explore's spirit filters and Related's "same spirit" rule (spirits.ts). The 2026-12-02
// audit found Caipirinha (cachaça) and Ti' Punch (rhum agricole) under "Other" in Explore, while Related already
// counted cachaça and rhum as rum: two lists that disagreed.
import { describe, expect, it, vi } from "vitest";
import recipes from "../src/recipes/collection.json";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { DEFAULT_EXPLORE_FILTERS, explore_entries, explore_results, recipe_spirits } from "../src/recipes/exploreCatalog";
import { parse_recipe } from "../src/recipes/parse";
import { base_spirits, FILTER_FAMILY, spirit_families } from "../src/recipes/spirits";
import type { Recipe } from "../src/recipes/types";
// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset interface
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));

const library = (id: string) => parse_recipe((recipes as Record<string, unknown>)[id]);
const drink = (...items: string[]): Recipe => ({
  ...library("gimlet"),
  ingredients: items.map((item) => ({ amount: "2", unit: "oz", item })),
});

describe("base spirits", () => {
  it("cachaça and rhum agricole are rum for the filter, and keep their own names", () => {
    expect(recipe_spirits(library("caipirinha"))).toEqual(["Rum"]);
    expect(recipe_spirits(library("ti-punch"))).toEqual(["Rum"]);
    expect(base_spirits(library("caipirinha").ingredients.map((i) => i.item)).map((s) => s.name)).toContain("cachaça");
    expect(base_spirits(["rhum agricole blanc"]).map((s) => s.name)).toEqual(["rhum agricole"]);
    expect(base_spirits(["cachaca"]).map((s) => s.name)).toEqual(["cachaça"]);
  });

  it("each filter finds its spirits", () => {
    const cases: [string, string][] = [
      ["daiquiri", "Rum"],
      ["margarita", "Tequila"],
      ["mezcal-negroni", "Mezcal"],
      ["manhattan", "Whiskey"],
      ["sidecar", "Brandy"],
      ["pisco-sour", "Brandy"],
      ["gimlet", "Gin"],
      ["cosmopolitan", "Vodka"],
      ["aperol-spritz", "Other"],
    ];
    for (const [id, spirit] of cases) expect(recipe_spirits(library(id)), id).toContain(spirit);
    expect(recipe_spirits(library("mezcal-negroni"))).not.toContain("Tequila");
  });

  it("whisky, whiskey, bourbon, rye and Scotch are all whiskey; genever and Old Tom are gin; calvados and cognac brandy", () => {
    for (const item of ["Irish whiskey", "blended Scotch whisky", "bourbon", "rye", "Japanese whisky"])
      expect(recipe_spirits(drink(item)), item).toEqual(["Whiskey"]);
    for (const item of ["genever", "Old Tom gin", "London dry gin"]) expect(recipe_spirits(drink(item)), item).toEqual(["Gin"]);
    for (const item of ["calvados", "cognac", "armagnac", "apple brandy", "applejack"])
      expect(recipe_spirits(drink(item)), item).toEqual(["Brandy"]);
  });

  it("flavourings, liqueurs, bread and alcohol-free versions aren't a base spirit", () => {
    for (const item of [
      "rum extract",
      "coffee liqueur",
      "non-alcoholic gin alternative",
      "alcohol-free rum",
      "rye bread",
      "ginger syrup",
      "whiskey barrel-aged bitters",
      "zero-proof tequila",
    ])
      expect(base_spirits([item]), item).toEqual([]);
    expect(recipe_spirits(drink("ginger beer", "lime juice"))).toEqual(["Other"]);
  });

  it("Related's spirit families are the filter's groups: tequila and mezcal are both agave", () => {
    expect(FILTER_FAMILY.Tequila).toBe("agave");
    expect(FILTER_FAMILY.Mezcal).toBe("agave");
    expect(spirit_families(["cachaça", "lime"])).toEqual(new Set(["rum"]));
    expect(spirit_families(["mezcal", "blanco tequila"])).toEqual(new Set(["agave"]));
  });
});

describe("the whole library", () => {
  it("Explore's spirit filter and Related's spirit family agree for every cocktail", () => {
    const wrong: string[] = [];
    for (const dish of COLLECTION.filter((d) => d.kind === "cocktail")) {
      const r = library(dish.id);
      const filters = recipe_spirits(r).filter((s) => s !== "Other");
      const families = spirit_families(r.ingredients.map((i) => i.item));
      const expected = new Set(filters.map((s) => FILTER_FAMILY[s]));
      if ([...expected].sort().join() !== [...families].sort().join()) wrong.push(`${dish.id}: ${filters} / ${[...families]}`);
    }
    expect(wrong).toEqual([]);
  });

  it("the Rum filter in Explore lists Caipirinha and Ti' Punch", () => {
    const rum = explore_results(explore_entries(null), { ...DEFAULT_EXPLORE_FILTERS, kind: "cocktail", spirit: "Rum" }, "").map(
      (r) => r.dish.id,
    );
    expect(rum).toContain("caipirinha");
    expect(rum).toContain("ti-punch");
  });
});
