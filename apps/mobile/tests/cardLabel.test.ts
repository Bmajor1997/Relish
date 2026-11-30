// The "Vegetable-forward" label on Home and Explore cards: worked out from the recipe the card actually opens (a
// Premium vegetarian or vegan opens that version), never on a drink, never when the rule can't check the recipe, and
// the same answer as the recipe page and the "Vegetable-forward meals" row.
import { describe, expect, it, vi } from "vitest";
import { card_label, opening_recipe, vegetable_forward_dishes } from "../src/recipes/cardLabel";
import { COLLECTION } from "../src/recipes/collectionPhotos";
import { home_shelves, SHELVES } from "../src/recipes/shelves";
import type { Diet } from "../src/recipes/types";
import { is_vegetable_forward, VEGETABLE_FORWARD, vegetable_forward_reason } from "../src/recipes/vegetableForward";

// eslint-disable-next-line @typescript-eslint/naming-convention -- expo-asset's own method name
vi.mock("expo-asset", () => ({ Asset: { fromModule: () => ({}) } }));

const DIETS: (Diet | null)[] = [null, "vegetarian", "vegan"];
const dish = (id: string) => COLLECTION.find((d) => d.id === id)!;
const meals = COLLECTION.filter((d) => d.kind === "meal");

describe("the card label", () => {
  it("never labels a drink, for any diet", () => {
    const drinks = COLLECTION.filter((d) => d.kind === "cocktail");
    expect(drinks.length).toBeGreaterThan(300);
    for (const diet of DIETS) for (const d of drinks) expect(card_label(d, diet), d.id).toBeNull();
  });

  it("labels exactly the meals whose opened recipe meets the rule, with the same wording everywhere", () => {
    for (const diet of DIETS) {
      for (const d of meals) {
        const opened = opening_recipe(d, diet)!;
        expect(card_label(d, diet), `${d.id} ${diet}`).toBe(is_vegetable_forward(opened.recipe, "meal") ? VEGETABLE_FORWARD : null);
      }
    }
    // A real share of meals, not all of them.
    const labelled = vegetable_forward_dishes(null).length;
    expect(labelled).toBeGreaterThan(30);
    expect(labelled).toBeLessThan(meals.length / 2);
    expect(VEGETABLE_FORWARD).toBe("Vegetable-forward");
  });

  it("shows nothing when the rule can't check the recipe (amounts it can't measure, too little to go on)", () => {
    const unsure = meals.filter((d) => {
      const why = vegetable_forward_reason(opening_recipe(d, null)!.recipe, "meal").why;
      return why === "unknown sweetener or rich-ingredient quantity" || why === "too little to go on";
    });
    expect(unsure.length).toBeGreaterThan(10);
    for (const d of unsure) expect(card_label(d, null), d.id).toBeNull();
  });

  it("shows nothing for meals the rule turns down (deep-fried, processed meat, rich, sweet)", () => {
    const refused = meals.filter((d) =>
      ["deep-fried", "processed meat", "rich", "sweet"].includes(vegetable_forward_reason(opening_recipe(d, null)!.recipe, "meal").why),
    );
    expect(refused.length).toBeGreaterThan(50);
    for (const d of refused) expect(card_label(d, null), d.id).toBeNull();
  });
});

describe("dietary versions", () => {
  it("labels a card from the version that opens, not the regular recipe", () => {
    // Ropa vieja is beef; the vegan version that opens for a Premium vegan is built on plants.
    const ropa = dish("ropa-vieja");
    expect(card_label(ropa, null)).toBeNull();
    const vegan = opening_recipe(ropa, "vegan")!;
    expect(vegan.diet).toBe("vegan");
    expect(vegan.recipe.title).not.toBe(opening_recipe(ropa, null)!.recipe.title);
    expect(card_label(ropa, "vegan")).toBe(VEGETABLE_FORWARD);
  });

  it("opens and labels the regular recipe when it already fits the diet", () => {
    const already = meals.find((d) => opening_recipe(d, "vegan")?.diet === null && opening_recipe(d, null) !== null)!;
    expect(already).toBeDefined();
    expect(opening_recipe(already, "vegan")!.recipe).toEqual(opening_recipe(already, null)!.recipe);
    expect(card_label(already, "vegan")).toBe(card_label(already, null));
  });

  it("never loses a label in a version for these meals, and gains some", () => {
    const regular = new Set(vegetable_forward_dishes(null).map((d) => d.id));
    for (const diet of ["vegetarian", "vegan"] as const) {
      const ids = vegetable_forward_dishes(diet).map((d) => d.id);
      for (const id of regular) expect(ids, `${id} ${diet}`).toContain(id);
      expect(ids.length).toBeGreaterThan(regular.size);
    }
  });
});

describe("the Vegetable-forward meals row agrees with the cards", () => {
  it("has the same meals as the labelled cards", () => {
    expect(vegetable_forward_dishes(null).map((d) => d.id)).toEqual(SHELVES["vegetable-forward"].dishes.map((d) => d.id));
  });

  it("uses the labelled meals for this person's diet on Home", () => {
    const vegan = vegetable_forward_dishes("vegan");
    const row = home_shelves(20000, 10, "both", vegan).find((s) => s.id === "vegetable-forward")!;
    expect(row.dishes).toHaveLength(10);
    for (const d of row.dishes) expect(card_label(d, "vegan")).toBe(VEGETABLE_FORWARD);
    // Without a list, it is the regular row as before.
    expect(home_shelves(20000)).toEqual(home_shelves(20000, 10, "both", vegetable_forward_dishes(null)));
  });
});

describe("the drawn label", () => {
  it("can only break after a hyphen, never inside a word", async () => {
    const { breakable } = await import("../src/ui/breakable");
    expect(breakable("Vegetable-forward")).toBe("Vegetable-​forward");
    expect(breakable("Vegetable-forward").replace(/​/g, "")).toBe("Vegetable-forward");
  });
});
