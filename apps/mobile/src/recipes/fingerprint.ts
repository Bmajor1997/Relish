// The key a recipe's built nutrition is found by (scripts/build_nutrition.py writes the same keys). Kept apart from
// nutrition.ts, which loads the built numbers, so the build's own script (scripts/alcohol_free_versions.mjs) can use it.
import type { Ingredient } from "./types";

type Line = Pick<Ingredient, "amount" | "unit" | "item">;

/**
 * FNV-1a over the servings and the ingredient lines, as scripts/nutrition_rules.py `fingerprint` writes it. Any change
 * to an amount, unit, item or the yield gives a different key.
 */
export function recipe_fingerprint(recipe: { servings: number; ingredients: Line[] }): string {
  const text = `${recipe.servings}\n${recipe.ingredients.map((i) => `${i.amount}|${i.unit}|${i.item}`).join("\n")}`;
  let hash = 0x811c9dc5;
  for (const ch of text) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, "0")}${recipe.ingredients.length.toString(16).padStart(2, "0")}`;
}

/**
 * The key for a recipe's built nutrition. A drink's alcohol-free version written as a sentence has no ingredient list,
 * so its method (the sentence and what comes from the original) stands in for the lines; nothing else has an empty list.
 */
export function facts_key(recipe: { servings: number; ingredients: Line[]; steps?: string[] }): string {
  if (recipe.ingredients.length || !recipe.steps?.length) return recipe_fingerprint(recipe);
  return `m${recipe_fingerprint({ servings: recipe.servings, ingredients: recipe.steps.map((step) => ({ amount: "", unit: "", item: step })) })}`;
}
