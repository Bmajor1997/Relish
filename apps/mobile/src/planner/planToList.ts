// Putting the week's planned meals on the shopping list, from the Meal plan or from an empty shopping list. Each
// planned meal goes on once (shoppingList.add_planned remembers it), and only what the pantry certainly has is left out.
import { match_ingredient } from "./ingredientNames";
import type { PlannedRecipe } from "./mealPlan";
import { pantry_keys, type PantryItem } from "./pantryInventory";
import type { PlannedResult } from "./shoppingList";
import type { Recipe } from "../recipes/types";

type Shopping = {
  add_planned(
    entries: { id: string; recipe: Recipe; servings?: number }[],
    options?: { skip?: (item: string) => boolean },
  ): Promise<PlannedResult>;
};

/** Planned meals whose servings aren't all on the list yet (`on_list`: servings already added, by plan entry id). */
export function planned_not_on_list(entries: readonly PlannedRecipe[], on_list: Readonly<Record<string, number>>): PlannedRecipe[] {
  return entries.filter((e) => (on_list[e.id] ?? 0) < (e.servings ?? (e.recipe.servings || 1)));
}

/** Adds the planned meals' ingredients and says what happened, in one sentence or a few. */
export async function add_planned_to_list(shopping: Shopping, pantry: PantryItem[], entries: readonly PlannedRecipe[]): Promise<string> {
  const have = pantry_keys(pantry);
  const { skipped, added, already, covered } = await shopping.add_planned(
    entries.map((e) => ({ id: e.id, recipe: e.recipe, servings: e.servings })),
    { skip: (item) => match_ingredient(item, have).strength === "have" },
  );
  const recipes = (n: number) => `${n} ${n === 1 ? "recipe" : "recipes"}`;
  if (!added && !covered) return "This week's recipes are already on your list.";
  return [
    added ? `Added ingredients for ${recipes(added)}.` : "",
    already ? `${recipes(already)} already on your list ${already === 1 ? "was" : "were"} not added again.` : "",
    covered ? `Your pantry has everything for ${recipes(covered)}.` : "",
    skipped.length ? `Left out what your pantry has: ${skipped.join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join(" ");
}
