// What "Add to log" saves for a recipe page.
import { valid_calories } from "./calories";
import { built_facts } from "../recipes/nutrition";
import type { Diet, Kind, Recipe } from "../recipes/types";
import { version_label, type NewEntry } from "./portionLog";

/** What gets logged for a recipe page: a snapshot of the recipe, its version and the nutrition the page shows. */
export function log_entry_for(
  kind: Kind,
  recipe: Recipe,
  {
    diet,
    amount,
    at,
    bundled_id,
    saved_id,
    mine,
    estimated_calories,
  }: {
    diet: Diet | null;
    amount: number;
    at: string;
    bundled_id?: string | null;
    saved_id?: string | null;
    mine?: boolean;
    estimated_calories?: number;
  },
): NewEntry {
  const facts = kind === "meal" && !recipe.cocktail ? built_facts(recipe) : null;
  return {
    kind,
    recipe,
    version: version_label(kind, recipe, diet),
    amount,
    at,
    ...(valid_calories(estimated_calories) ? { calories_per_serving: estimated_calories } : {}),
    ...(facts?.nutrition ? { nutrition: { per_serving: facts.nutrition.per_serving, at_least: facts.nutrition.at_least } } : {}),
    ...(bundled_id ? { bundled_id } : {}),
    ...(saved_id ? { saved_id } : {}),
    ...(mine ? { mine: true } : {}),
  };
}
