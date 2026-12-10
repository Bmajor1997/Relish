// What a Home or Explore card stands for: the recipe it actually opens (a Premium vegetarian or vegan opens that
// version; a drink in an alcohol-free row opens its alcohol-free version), and that recipe's badges, at most one in a
// row and two in a grid.
import { describe, expect, it, vi } from "vitest";
import { is_healthy_choice } from "../src/health/healthyChoice";
import { health_facts } from "../src/health/facts";
import { GRID_CARD_BADGE_LIMIT, ROW_CARD_BADGE_LIMIT } from "../src/health/rules";
import type { Diet } from "../src/recipes/types";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));
const { card_title, dish_badges, dish_card_badges, healthy_choice_dishes, opening_recipe, row_dishes } =
  await import("../src/recipes/cardLabel");
const { SHELVES } = await import("../src/recipes/shelves");
const { recipe_badges } = await import("../src/health/badges");
const { COLLECTION } = await import("../src/recipes/collectionPhotos");
const { curated_version } = await import("../src/recipes/curatedVersions");
const { bundled_recipe } = await import("../src/recipes/bundled");

const DIETS: (Diet | null)[] = [null, "vegetarian", "vegan"];
const dish = (id: string) => COLLECTION.find((d) => d.id === id)!;
const meals = COLLECTION.filter((d) => d.kind === "meal");
const drinks = COLLECTION.filter((d) => d.kind === "cocktail");
const with_af = drinks.filter((d) => {
  const regular = bundled_recipe(d);
  return !!regular && regular.cocktail?.alcoholic !== false && !!curated_version(regular, "non-alcoholic");
});

describe("card badges", () => {
  it("never gives a drink a meal badge, and never more than the limit", () => {
    for (const d of drinks) {
      expect(
        dish_badges(d, null).filter((b) => b !== "alcohol-free" && b !== "low-sugar"),
        d.id,
      ).toEqual([]);
      expect(dish_card_badges(d, null, [], ROW_CARD_BADGE_LIMIT).length).toBeLessThanOrEqual(1);
    }
    for (const d of meals.slice(0, 200)) {
      expect(dish_card_badges(d, null, ["more-protein", "more-vegetables"], ROW_CARD_BADGE_LIMIT).length).toBeLessThanOrEqual(1);
      expect(dish_card_badges(d, null, ["more-protein", "more-vegetables"], GRID_CARD_BADGE_LIMIT).length).toBeLessThanOrEqual(2);
    }
  });

  it("leads with Healthy choice on a meal that is one", () => {
    const healthy = healthy_choice_dishes(null);
    expect(healthy.length).toBeGreaterThan(20);
    for (const d of healthy) expect(dish_card_badges(d, null, [], ROW_CARD_BADGE_LIMIT), d.id).toEqual(["healthy-choice"]);
  });

  it("shows nothing but Healthy choice or Alcohol-free without goals", () => {
    for (const d of COLLECTION.slice(0, 300))
      for (const b of dish_card_badges(d, null, [], GRID_CARD_BADGE_LIMIT)) expect(["healthy-choice", "alcohol-free"]).toContain(b);
  });

  it("adds the badge for a goal when there's room", () => {
    const protein = meals.find((d) => !healthy_choice_dishes(null).includes(d) && dish_badges(d, null).includes("high-protein"))!;
    expect(protein).toBeDefined();
    expect(dish_card_badges(protein, null, ["more-protein"], ROW_CARD_BADGE_LIMIT)).toEqual(["high-protein"]);
    expect(dish_card_badges(protein, null, [], ROW_CARD_BADGE_LIMIT)).toEqual([]);
  });

  it("drops Under 500 calories when calories are hidden, but a meal stays a Healthy choice", () => {
    for (const d of meals.slice(0, 200)) expect(dish_badges(d, null, false, false), d.id).not.toContain("under-calories");
    for (const d of healthy_choice_dishes(null).slice(0, 30)) expect(dish_badges(d, null, false, false), d.id).toContain("healthy-choice");
  });
});

describe("Healthy choices", () => {
  it("are exactly the meals whose opened version is a healthy choice, for each diet", () => {
    for (const diet of DIETS) {
      const ids = new Set(healthy_choice_dishes(diet).map((d) => d.id));
      for (const d of meals) {
        const opened = opening_recipe(d, diet)!;
        expect(ids.has(d.id), `${d.id} ${diet}`).toBe(is_healthy_choice(health_facts(opened.recipe, "meal")));
      }
    }
  });
  it("are a real share of meals, not all of them", () => {
    const n = healthy_choice_dishes(null).length;
    expect(n).toBeGreaterThan(20);
    expect(n).toBeLessThan(meals.length / 3);
  });
});

describe("alcohol-free cards", () => {
  it("open the written alcohol-free version and use its name", () => {
    expect(with_af.length).toBeGreaterThan(20);
    for (const d of with_af) {
      const opened = opening_recipe(d, null, true)!;
      expect(opened.diet, d.id).toBe("non-alcoholic");
      expect(card_title(d, true), d.id).toBe(opened.recipe.title);
      expect(card_title(d, false), d.id).toBe(d.name);
    }
  });
  it("leave the regular recipe alone for a meal or a drink without a written version", () => {
    const meal = meals[0];
    expect(opening_recipe(meal, null, true)!.diet).toBeNull();
    const plain = drinks.find((d) => !with_af.includes(d) && bundled_recipe(d)?.cocktail?.alcoholic !== false);
    if (plain) expect(opening_recipe(plain, null, true)!.diet).toBeNull();
  });
  it("say Alcohol-free first on the card", () => {
    for (const d of with_af.slice(0, 20))
      expect(dish_card_badges(d, null, [], ROW_CARD_BADGE_LIMIT, { alcohol_free: true }), d.id).toEqual(["alcohol-free"]);
  });
  it("keep the diet versions for meals: a Premium vegan opens the vegan version", () => {
    const ropa = dish("ropa-vieja");
    expect(opening_recipe(ropa, "vegan")!.diet).toBe("vegan");
  });
});

describe("rows checked against the version each card opens", () => {
  it("Alcohol-free drinks holds only drinks whose alcohol-free version works out, so none opens with alcohol", () => {
    const ids = SHELVES["alcohol-free"].dishes.map((d) => d.id);
    expect(ids.length).toBeGreaterThan(0);
    for (const d of SHELVES["alcohol-free"].dishes) expect(opening_recipe(d, null, true)?.diet).toBe("non-alcoholic");
    expect(ids).not.toContain("old-fashioned");
    for (const d of SHELVES["dry-january"].dishes.filter((x) => x.kind === "cocktail"))
      expect(opening_recipe(d, null, true)?.diet).toBe("non-alcoholic");
  });
  it("a vegan's High-protein row holds only dishes whose vegan version is high in protein", () => {
    const vegan = row_dishes("high-protein", (kind) => (kind === "meal" ? "vegan" : null));
    expect(vegan.length).toBeGreaterThan(0);
    for (const d of vegan) expect(recipe_badges(health_facts(opening_recipe(d, "vegan")!.recipe, "meal"))).toContain("high-protein");
    expect(vegan.map((d) => d.id)).not.toContain("ajiaco");
    expect(vegan.map((d) => d.id)).not.toContain("encebollado");
    // Without a diet, the row is the regular recipes' row.
    expect(row_dishes("high-protein", () => null).map((d) => d.id)).toEqual(SHELVES["high-protein"].dishes.map((d) => d.id));
  });
});
