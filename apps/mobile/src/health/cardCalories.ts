import type { Kind, Recipe } from "../recipes/types";
import { health_facts, known } from "./facts";

/** A card's calories for its detail line ("294 cal"), for a recipe whose calories are known. */
export function recipe_calories(recipe: Recipe, kind: Kind): string[] {
  const calories = known(health_facts(recipe, kind), "calories");
  return calories === null ? [] : [`${Math.round(calories)} cal`];
}
