// Diet labels for ingredients whose safety depends on how they are made (oat drinks, seasoning blends, fortified
// wine), plant milks that aren't dairy, and sweet ingredients that aren't low-carb. Found in the 2026-12-02 audit of
// main b7bca36: Matcha Shochu Oat Latte and the vegan Coconut Coquito and Death Flip were called gluten-free with
// plain oat milk, and those vegan versions weren't called vegan because "oat milk" was read as milk.
import { describe, expect, it } from "vitest";
import recipes from "../src/recipes/collection.json";
import variants from "../src/recipes/collectionVariants.json";
import { bundled_diet_profile } from "../src/recipes/dietProfile";
import { diet_profile } from "../src/recipes/diets";
import { parse_recipe } from "../src/recipes/parse";
import type { Diet, Kind, Recipe } from "../src/recipes/types";

const library = (id: string) => parse_recipe((recipes as Record<string, unknown>)[id]);
const version = (id: string, diet: Diet) => parse_recipe((variants as Record<string, Record<string, unknown>>)[id][diet]);
const kind_of = (r: Recipe): Kind => (r.cocktail ? "cocktail" : "meal");
/** A one-ingredient-line change to a plain recipe, to test one wording at a time. */
const with_line = (item: string, base = "gimlet", amount = "2", unit = "oz"): Recipe => {
  const r = library(base);
  return { ...r, ingredients: [...r.ingredients, { amount, unit, item }], allergens: [] };
};
const status = (r: Recipe, diet: Diet) => diet_profile(r, kind_of(r)).status[diet]?.status;

describe("oats and oat drinks", () => {
  it("the three recipes from the audit no longer claim gluten-free with plain oat milk", () => {
    expect(bundled_diet_profile("matcha-shochu-oat-latte", library("matcha-shochu-oat-latte"), "cocktail").fits).not.toContain(
      "gluten-free",
    );
    for (const id of ["coconut-coquito", "death-flip"]) {
      const v = version(id, "vegan");
      expect(diet_profile(v, "cocktail").fits, id).not.toContain("gluten-free");
      expect(diet_profile(v, "cocktail").status["gluten-free"]?.status, id).toBe("review");
    }
  });

  it("oat milk, oat cream and oat creamer, in any spelling, wait for a check; a gluten-free one is gluten-free", () => {
    for (const item of [
      "unsweetened oat milk",
      "Oat Milk",
      "oat-milk",
      "oatmilk",
      "barista oat milk",
      "oat cream",
      "oat creamer",
      "oat yogurt",
    ])
      expect(status(with_line(item), "gluten-free"), item).toBe("review");
    for (const item of ["gluten-free oat milk", "certified gluten-free oat milk (such as Oatly)", "gluten-free oat cream"])
      expect(status(with_line(item), "gluten-free"), item).toBe("fits");
  });

  it("oats themselves are still not gluten-free unless the line says so", () => {
    for (const item of ["old-fashioned rolled oats", "steel-cut oats", "oatmeal", "oat flakes", "oat bran", "oat flour"])
      expect(status(with_line(item, "oatmeal", "1", "cup"), "gluten-free"), item).toBe("option");
    expect(status(with_line("certified gluten-free rolled oats", "greek-salad", "1", "cup"), "gluten-free")).toBe("fits");
  });

  it("rice milk can be made with barley enzymes, so it waits for a check too; soy and almond milk don't hold gluten", () => {
    expect(status(with_line("rice milk"), "gluten-free")).toBe("review");
    expect(status(with_line("unsweetened soy milk"), "gluten-free")).toBe("fits");
    expect(status(with_line("unsweetened almond milk"), "gluten-free")).toBe("fits");
  });

  it("plant milks aren't dairy, so they don't stop a recipe being vegan or dairy-free", () => {
    for (const item of [
      "unsweetened oat milk",
      "oat-milk",
      "soy milk",
      "almond milk",
      "cashew milk",
      "oat cream",
      "soy yogurt",
      "oat creamer",
    ]) {
      expect(status(with_line(item), "dairy-free"), item).toBe("fits");
      expect(status(with_line(item), "vegan"), item).toBe("fits");
    }
    // Still dairy: the words before "milk" don't make it a plant milk.
    for (const item of [
      "whole milk",
      "evaporated milk",
      "milk chocolate",
      "buttermilk",
      "sweetened condensed milk",
      "oat and dairy milk blend",
    ])
      expect(status(with_line(item), "dairy-free"), item).not.toBe("fits");
  });

  it("a nut milk is still a nut, whatever else it is", () => {
    for (const item of ["almond milk", "cashew milk", "hazelnut milk", "macadamia milk"])
      expect(status(with_line(item), "nut-free"), item).not.toBe("fits");
    expect(status(with_line("oat milk"), "nut-free")).toBe("fits");
  });

  it("the vegan Coquito and Death Flip are called vegan and dairy-free again", () => {
    for (const id of ["coconut-coquito", "death-flip"]) {
      const fits = diet_profile(version(id, "vegan"), "cocktail").fits;
      expect(fits, id).toContain("vegan");
      expect(fits, id).toContain("dairy-free");
    }
  });
});

describe("other ingredients whose formulation decides", () => {
  it("cream sherry is fined like other sherry: not called vegan without a check, but it isn't dairy", () => {
    expect(status(with_line("cream sherry, to float"), "vegan")).toBe("review");
    expect(status(with_line("cream sherry, to float"), "dairy-free")).toBe("fits");
    expect(status(with_line("vegan cream sherry, to float"), "vegan")).toBe("fits");
    expect(bundled_diet_profile("fog-cutter", library("fog-cutter"), "cocktail").fits).not.toContain("vegan");
  });

  it("Cajun and Creole seasoning blends can hold wheat, like taco seasoning; a gluten-free blend or plain herbs don't", () => {
    for (const item of ["Cajun seasoning", "Creole seasoning", "salt-free Cajun seasoning", "Cajun or Creole seasoning"])
      expect(status(with_line(item, "greek-salad", "1", "tbsp"), "gluten-free"), item).toBe("review");
    for (const item of ["gluten-free Cajun seasoning", "Italian seasoning", "dried oregano"])
      expect(status(with_line(item, "greek-salad", "1", "tbsp"), "gluten-free"), item).toBe("fits");
    for (const id of ["shrimp-and-grits", "jambalaya", "cajun-shrimp-and-corn-rice-skillet"])
      expect(bundled_diet_profile(id, library(id), "meal").fits, id).not.toContain("gluten-free");
  });
});

describe("low-carb", () => {
  it("sweetened condensed milk, preserves and ginger wine are sugar, so these aren't called low-carb", () => {
    expect(bundled_diet_profile("coconut-coquito", library("coconut-coquito"), "cocktail").fits).not.toContain("low-carb");
    expect(diet_profile(version("coconut-coquito", "vegan"), "cocktail").fits).not.toContain("low-carb");
    for (const id of ["apricot-black-tea-whiskey-sour", "whisky-mac"])
      expect(bundled_diet_profile(id, library(id), "cocktail").fits, id).not.toContain("low-carb");
  });

  it("unsweetened milk and plain wine vinegar still don't count as sugar", () => {
    const eggs = library("scrambled-eggs");
    expect(bundled_diet_profile("scrambled-eggs", eggs, "meal").fits).toContain("low-carb");
    expect(bundled_diet_profile("greek-salad", library("greek-salad"), "meal").fits).toContain("low-carb");
  });
});

describe("the whole library", () => {
  const written = variants as Record<string, Record<string, unknown>>;

  it("every hand-written vegetarian or vegan version meets its own diet, or waits only for a brand check", () => {
    const wrong: string[] = [];
    for (const [id, versions] of Object.entries(written))
      for (const diet of ["vegetarian", "vegan"] as Diet[]) {
        if (!versions[diet] || versions[diet] === "same" || typeof versions[diet] === "string") continue;
        const v = parse_recipe(versions[diet]);
        const got = diet_profile(v, kind_of(library(id))).status[diet];
        if (got?.status !== "fits" && got?.status !== "review") wrong.push(`${id} ${diet}: ${got?.status} (${got?.why})`);
      }
    expect(wrong).toEqual([]);
  });

  it("no recipe or version is called gluten-free with an oat drink, oats or a seasoning blend that doesn't say gluten-free", () => {
    const risky = /\b(?:oat[- ]?(?:milk|cream|creamer|yogh?urt|drink)|oatmilk|oats|oatmeal|rice milk|cajun seasoning|creole seasoning)\b/i;
    const wrong: string[] = [];
    const check = (label: string, r: Recipe, fits: Diet[]) => {
      if (!fits.includes("gluten-free")) return;
      for (const i of r.ingredients) if (risky.test(i.item) && !/gluten-free/i.test(i.item)) wrong.push(`${label}: ${i.item}`);
    };
    for (const id of Object.keys(recipes)) {
      const r = library(id);
      check(id, r, bundled_diet_profile(id, r, kind_of(r)).fits);
      for (const [diet, v] of Object.entries(written[id] ?? {})) {
        if (typeof v === "string") continue;
        const pv = parse_recipe(v);
        check(`${id} (${diet})`, pv, diet_profile(pv, kind_of(r)).fits);
      }
    }
    expect(wrong).toEqual([]);
  });
});
