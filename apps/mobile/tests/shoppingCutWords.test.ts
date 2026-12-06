// "2 lb boneless, skinless chicken thighs" went on the shopping list as "4 lb boneless" (found on the emulator,
// 2026-12-06): the name stopped at the first comma. A part that is only a cut word now joins the next part.
import { expect, it } from "vitest";
import { shopping_display_name, shopping_name } from "../src/planner/shoppingList";

it("keeps the noun when an ingredient starts with a cut word and a comma", () => {
  expect(shopping_display_name("boneless, skinless chicken thighs, cut into 1 1/2 inch pieces")).toBe("boneless skinless chicken thighs");
  expect(shopping_display_name("bone-in, skin-on chicken thighs")).toBe("bone-in skin-on chicken thighs");
  expect(shopping_name("Boneless, skinless chicken breasts, pounded thin")).toBe("boneless skinless chicken breasts");
});

it("still drops the preparation after an ordinary name", () => {
  expect(shopping_display_name("Roma tomato, diced (about 1 cup)")).toBe("Roma tomato");
  expect(shopping_display_name("onion, finely chopped")).toBe("onion");
  expect(shopping_display_name("lime wedges, to serve")).toBe("lime wedges");
});

it("treats garlic cloves as the garlic in the pantry, but keeps cloves the spice apart", async () => {
  const { match_ingredient, ingredient_key } = await import("../src/planner/ingredientNames");
  const pantry = new Map([[ingredient_key("Garlic"), "Garlic"]]);
  expect(match_ingredient("garlic cloves, thinly sliced", pantry)).toEqual({ strength: "have", with: "Garlic" });
  expect(match_ingredient("3 cloves garlic, minced", pantry).strength).not.toBe("missing");
  expect(ingredient_key("whole cloves")).toBe("clove");
});
