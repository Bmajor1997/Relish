// Someone's own recipe may leave its times blank. Its page shows a dash; nothing may claim it needs no cooking.
import { expect, it } from "vitest";
import { recipe_as_text } from "../src/recipes/format";
import type { Recipe } from "../src/recipes/types";

it("doesn't tell people a shared recipe needs no cooking when its times were left blank", () => {
  const recipe = {
    title: "Slow roasted tomato soup",
    description: "",
    servings: 4,
    prep_minutes: 0,
    cook_minutes: 0,
    ingredients: [{ amount: "2", unit: "cups", item: "milk" }],
    steps: ["Simmer for 2 hours."],
    allergens: ["milk"],
  } as unknown as Recipe;
  expect(recipe_as_text(recipe)).not.toContain("No cooking");
});
