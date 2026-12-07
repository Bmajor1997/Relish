// What "Add to log" saves for a recipe page.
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
  }: { diet: Diet | null; amount: number; at: string; bundled_id?: string | null; saved_id?: string | null; mine?: boolean },
): NewEntry {
  const facts = kind === "meal" && !recipe.cocktail ? built_facts(recipe) : null;
  return {
    kind,
    recipe,
    version: version_label(kind, recipe, diet),
    amount,
    at,
    ...(facts?.nutrition ? { nutrition: { per_serving: facts.nutrition.per_serving, at_least: facts.nutrition.at_least } } : {}),
    ...(bundled_id ? { bundled_id } : {}),
    ...(saved_id ? { saved_id } : {}),
    ...(mine ? { mine: true } : {}),
  };
}
