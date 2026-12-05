// What the ingredient list on a recipe page is for: "Ingredients for 2 servings", "Makes 1 drink", "Ingredients for
// 4 drinks". The amounts below it are scaled to that number; per-serving nutrition never changes with it.
import type { Kind, Recipe } from "./types";

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * The heading beside the serving control. `servings` is what the person chose; a version written as a sentence (no
 * ingredient list) can't be scaled, so it always says what the recipe makes.
 */
export function ingredients_heading(kind: Kind, recipe: Pick<Recipe, "servings" | "ingredients" | "cocktail">, servings: number): string {
  const fixed = recipe.ingredients.length === 0;
  const n = fixed ? Math.max(1, recipe.servings || 1) : Math.max(1, servings);
  const alcohol_free = kind === "cocktail" && recipe.cocktail?.alcoholic === false ? " (alcohol-free)" : "";
  if (kind === "cocktail") {
    if (fixed || n === 1) return `Makes ${plural(n, "drink", "drinks")}${alcohol_free}`;
    return `Ingredients for ${plural(n, "drink", "drinks")}${alcohol_free}`;
  }
  return fixed ? `Makes ${plural(n, "serving", "servings")}` : `Ingredients for ${plural(n, "serving", "servings")}`;
}

/** Said under the heading when the method holds the amounts (a version written as a sentence). */
export const METHOD_HAS_AMOUNTS = "Everything you need is in the method below.";
