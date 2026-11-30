import type { Kind, Recipe, SavedRecipe } from "./types";

export type SavedFilter = "all" | Kind;

/** Search by recipe name or ingredient, and filter to meals or drinks. */
/** `folder` limits the list to one Saved folder (Premium); null shows every folder. */
export function filter_saved(list: SavedRecipe[], query: string, filter: SavedFilter, folder: string | null = null): SavedRecipe[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter((s) => {
    if (filter !== "all" && s.kind !== filter) return false;
    if (folder !== null && s.folder !== folder) return false;
    if (!words.length) return true;
    const haystack = [s.recipe.title, s.recipe.description, ...s.recipe.ingredients.map((i) => i.item)].join(" ").toLowerCase();
    return words.every((w) => haystack.includes(w));
  });
}

/** Prep, cooking and any waiting (marinating, chilling and so on). */
export const recipe_minutes = (r: Recipe) => r.prep_minutes + r.cook_minutes + (r.wait_minutes ?? 0);
export const total_minutes = (s: SavedRecipe) => recipe_minutes(s.recipe);
