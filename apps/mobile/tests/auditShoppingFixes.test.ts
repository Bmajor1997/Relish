// The 2026-12-05 emulator audit of "Add missing to shopping list" found:
// 1. Names cut at the first comma ("4 lb boneless"), and "chopped cilantro, basmati rice and naan, to serve" losing
//    the rice and naan.
// 2. A recipe added from its screen and then from the meal plan was on the list twice (4 lb of chicken for 2 lb).
// 3. "2 can (28 oz) crushed tomatoes" and "2 small bunch cilantro".
// (4, the recipe screen not saying what the Pantry left out, is covered in chooseIngredients.component.test.ts.)
import { describe, expect, it } from "vitest";
import collection from "../src/recipes/collection.json";
import { always_on_hand, ingredient_key, ingredient_names } from "../src/planner/ingredientNames";
import { add_recipe_to_list, create_shopping_list, shopping_label, unit_label } from "../src/planner/shoppingList";
import type { Recipe } from "../src/recipes/types";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: async (k: string) => data.get(k) ?? null,
    setItem: async (k: string, v: string) => void data.set(k, v),
    removeItem: async (k: string) => void data.delete(k),
  };
};
let n = 0;
const ids = () => `a${++n}`;
const tikka = (collection as unknown as Record<string, Recipe>)["chicken-tikka-masala"];
const ajiaco = (collection as unknown as Record<string, Recipe>)["ajiaco"];
const labels = (recipe: Recipe, servings?: number) =>
  add_recipe_to_list([], recipe, { new_id: ids, servings }).map((i) => shopping_label(i));

describe("1. full ingredient names on the list", () => {
  it("keeps the ingredient after descriptive words and a comma", () => {
    expect(ingredient_names("boneless, skinless chicken thighs, cut into 1 1/2 inch pieces")).toEqual(["boneless skinless chicken thighs"]);
    expect(labels(tikka, 8)).toContain("4 lb boneless skinless chicken thighs");
    expect(labels(tikka, 8)).not.toContain("4 lb boneless");
  });

  it("lists each thing served with the dish, so none is lost", () => {
    expect(ingredient_names("chopped cilantro, basmati rice and naan, to serve")).toEqual(["chopped cilantro", "basmati rice", "naan"]);
    const list = labels(tikka);
    for (const item of ["chopped cilantro", "basmati rice", "naan"]) expect(list).toContain(item);
    expect(ingredient_names("salsa, guacamole and sour cream, to serve")).toEqual(["salsa", "guacamole", "sour cream"]);
  });

  it("still drops how an ingredient is prepared", () => {
    expect(ingredient_names("lemon, zested and juiced")).toEqual(["lemon"]);
    expect(ingredient_names("green onions, whites and greens separated")).toEqual(["green onions"]);
    expect(ingredient_names("English muffins, split and toasted")).toEqual(["English muffins"]);
    expect(ingredient_names("simple syrup, or to taste")).toEqual(["simple syrup"]);
    expect(ingredient_names("Kashmiri chili powder or sweet paprika, divided")).toEqual(["Kashmiri chili powder or sweet paprika"]);
  });

  it("keeps a shared amount with the whole list rather than guessing how to split it", () => {
    const [item] = add_recipe_to_list(
      [],
      { ...tikka, title: "Bowl", ingredients: [{ amount: "1", unit: "tsp", item: "salt, pepper and parsley" }] },
      { new_id: ids },
    );
    expect(shopping_label(item)).toBe("1 tsp salt, pepper and parsley");
  });

  it("matches the Pantry on the full name", () => {
    expect(ingredient_key("boneless, skinless chicken thighs")).toBe("chicken thigh");
  });

  it("lists the broth in 'water or chicken broth'; plain water is still left off", () => {
    expect(always_on_hand("water or low-sodium chicken broth")).toBe(false);
    expect(always_on_hand("cold water")).toBe(true);
  });
});

describe("2. a recipe added from its screen and then from the meal plan", () => {
  it("isn't doubled, and the person is asked to check the amounts", async () => {
    const list = create_shopping_list(memory(), "u", { new_id: ids });
    await list.add_missing(ajiaco.ingredients, ajiaco.title, { servings: 6, recipe_servings: ajiaco.servings });
    const first = (await list.list()).map(shopping_label);
    const result = await list.add_planned([{ id: "p1", recipe: ajiaco, servings: 6 }]);
    expect((await list.list()).map(shopping_label)).toEqual(first);
    expect(first).toContain("2 lb bone-in chicken breasts or thighs");
    expect(result.review).toContain("bone-in chicken breasts or thighs");
    expect(result.added + result.already).toBe(1);
    expect(result.covered).toBe(0);
  });

  it("adds the same recipe planned on a second day in full", async () => {
    const list = create_shopping_list(memory(), "u", { new_id: ids });
    await list.add_missing(ajiaco.ingredients, ajiaco.title, { servings: 6, recipe_servings: 6 });
    await list.add_planned([
      { id: "p1", recipe: ajiaco, servings: 6 },
      { id: "p2", recipe: ajiaco, servings: 6 },
    ]);
    expect((await list.list()).map(shopping_label)).toContain("4 lb bone-in chicken breasts or thighs");
  });

  it("adds only ingredients the recipe screen didn't add", async () => {
    const list = create_shopping_list(memory(), "u", { new_id: ids });
    await list.add_missing(ajiaco.ingredients.slice(0, 1), ajiaco.title, { servings: 6, recipe_servings: 6 });
    const result = await list.add_planned([{ id: "p1", recipe: ajiaco, servings: 6 }]);
    const after = (await list.list()).map(shopping_label);
    expect(after.filter((l) => l.includes("chicken breasts"))).toEqual(["2 lb bone-in chicken breasts or thighs"]);
    expect(after).toContain("3 ears corn");
    expect(result.added).toBe(1);
  });
});

describe("3. counted units read naturally", () => {
  it("makes the counted word plural and says the size is for each", () => {
    expect(unit_label("can (28 oz)", 2)).toBe("cans (28 oz each)");
    expect(unit_label("can (28 oz)", 1)).toBe("can (28 oz)");
    expect(unit_label("small bunch", 2)).toBe("small bunches");
    expect(labels(tikka, 8)).toContain("2 cans (28 oz each) crushed tomatoes");
  });

  it("adds two small bunches together", async () => {
    const list = create_shopping_list(memory(), "u", { new_id: ids });
    await list.add_planned([
      { id: "p1", recipe: ajiaco, servings: 6 },
      { id: "p2", recipe: ajiaco, servings: 6 },
    ]);
    expect((await list.list()).map(shopping_label)).toContain("2 small bunches cilantro");
  });
});

describe("1. leading preparation words", () => {
  it("keeps the ingredient after them", () => {
    expect(ingredient_names("peeled, deveined raw shrimp")).toEqual(["peeled deveined raw shrimp"]);
    expect(ingredient_names("bone-in, skin-on chicken pieces (drumsticks, thighs and halved breasts)")).toEqual([
      "bone-in skin-on chicken pieces",
    ]);
    expect(ingredient_names("mild Italian sausage, casings removed")).toEqual(["mild Italian sausage"]);
    expect(ingredient_names("large eggs, beaten")).toEqual(["large eggs"]);
    expect(ingredient_names("French fries, coleslaw or peas and rice, to serve")).toEqual(["French fries", "coleslaw", "peas and rice"]);
  });
});
