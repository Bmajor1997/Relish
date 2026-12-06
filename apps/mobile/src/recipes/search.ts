import { filter_by_words } from "./textSearch";
import type { Kind, Recipe, SavedRecipe } from "./types";

/** "mine": the person's own recipes ("My Recipes"). */
export type SavedFilter = "all" | Kind | "mine";

/** Search by recipe name or ingredient, and filter to meals or drinks. */
/** `folder` limits the list to one Saved folder (Premium); null shows every folder. */
export function filter_saved(list: SavedRecipe[], query: string, filter: SavedFilter, folder: string | null = null): SavedRecipe[] {
  const shown = list.filter(
    (s) => (filter === "all" || (filter === "mine" ? s.mine === true : s.kind === filter)) && (folder === null || s.folder === folder),
  );
  // Word-aware (textSearch.ts): "gin" finds gin, not ginger; "ging" still finds ginger.
  return filter_by_words(shown, query, (s) => [s.recipe.title, s.recipe.description, ...s.recipe.ingredients.map((i) => i.item)].join(" "));
}

/** Prep, cooking and any waiting (marinating, chilling and so on). */
export const recipe_minutes = (r: Recipe) => r.prep_minutes + r.cook_minutes + (r.wait_minutes ?? 0);
export const total_minutes = (s: SavedRecipe) => recipe_minutes(s.recipe);
