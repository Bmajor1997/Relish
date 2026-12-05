// "Choose ingredients" on a recipe: which of its ingredients to put on the shopping list, for the version and serving
// count on screen. Nothing changes on the list until the person confirms.
import { format_ingredient } from "../recipes/format";
import { scale_amount } from "../recipes/scale";
import type { Ingredient, Recipe } from "../recipes/types";
import { always_on_hand, match_ingredient } from "./ingredientNames";
import { on_list_for, shopping_name, type ShoppingItem } from "./shoppingList";

export type IngredientChoice = {
  /** Position in the recipe's ingredient list, used as the choice's id. */
  index: number;
  ingredient: Ingredient;
  /** The line as shown, scaled to the servings on screen ("4 lb boneless, skinless chicken thighs"). */
  label: string;
  /** Why it starts unselected, or what to check, if anything. */
  status: "missing" | "pantry" | "maybe_pantry" | "on_list";
  /** The Pantry item it matched, for the note. */
  pantry_name?: string;
  /** Selected when the picker opens: not a confident Pantry match and not already on the list for this recipe. */
  selected: boolean;
};

/**
 * The recipe's shopping ingredients, scaled to `servings`. Water and ice are never offered. A confident Pantry match
 * and an ingredient already on the list (unticked, for this recipe) start unselected but can still be chosen.
 */
export function ingredient_choices(
  recipe: Recipe,
  servings: number,
  { pantry, list }: { pantry: Map<string, string>; list: ShoppingItem[] },
): IngredientChoice[] {
  const factor = recipe.servings ? servings / recipe.servings : 1;
  return recipe.ingredients.flatMap((ingredient, index): IngredientChoice[] => {
    if (always_on_hand(ingredient.item) || !shopping_name(ingredient.item)) return [];
    const label = format_ingredient({ ...ingredient, amount: scale_amount(ingredient.amount, factor) });
    if (on_list_for(list, ingredient, recipe.title)) return [{ index, ingredient, label, status: "on_list", selected: false }];
    const match = match_ingredient(ingredient.item, pantry);
    if (match.strength === "have") return [{ index, ingredient, label, status: "pantry", pantry_name: match.with, selected: false }];
    if (match.strength === "maybe") return [{ index, ingredient, label, status: "maybe_pantry", pantry_name: match.with, selected: true }];
    return [{ index, ingredient, label, status: "missing", selected: true }];
  });
}

export const choice_note = (choice: IngredientChoice): string | null =>
  choice.status === "pantry"
    ? `In your Pantry${choice.pantry_name ? ` (${choice.pantry_name})` : ""}`
    : choice.status === "maybe_pantry"
      ? `Check your Pantry: you have ${choice.pantry_name ?? "something similar"}`
      : choice.status === "on_list"
        ? "Already on your shopping list for this recipe"
        : null;

export const confirm_label = (count: number): string =>
  count === 0 ? "Choose ingredients to add" : `Add ${count} ${count === 1 ? "ingredient" : "ingredients"}`;

const names = (list: string[]) => (list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list.at(-1)}`);

/** What happened, in one message: what was added, what was already there, and what was left out because of the Pantry. */
export function added_message({
  added,
  already,
  left_in_pantry,
}: {
  added: string[];
  already: string[];
  left_in_pantry: string[];
}): string {
  const parts: string[] = [];
  if (added.length) parts.push(`Added ${added.length} ${added.length === 1 ? "ingredient" : "ingredients"}: ${names(added)}.`);
  if (already.length)
    parts.push(`Already on your shopping list, so not added again: ${names(already)}. Check the amounts for your servings.`);
  if (left_in_pantry.length) parts.push(`Left out because your Pantry has them: ${names(left_in_pantry)}.`);
  return parts.join(" ") || "Nothing was added.";
}
