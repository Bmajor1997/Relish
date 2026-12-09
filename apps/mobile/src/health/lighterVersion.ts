// The written lighter versions that ship with the app (data/recipes/src "@@ lighter", built to collectionLighter.json).
// One is offered only when the build's numbers show it is meaningfully lighter than the regular recipe.
import lighter_versions from "../recipes/collectionLighter.json";
import recipes from "../recipes/collection.json";
import { built_facts, type NutrientValues } from "../recipes/nutrition";
import { parse_recipe } from "../recipes/parse";
import type { Recipe } from "../recipes/types";
import { is_meaningfully_lighter } from "./lighter";

export type LighterVersion = { recipe: Recipe; regular: NutrientValues; lighter: NutrientValues };

const cache = new Map<string, LighterVersion | null>();

/** The lighter version of a library dish, with both recipes' per-serving numbers, or null. */
export function bundled_lighter(id: string | null | undefined): LighterVersion | null {
  if (!id) return null;
  if (cache.has(id)) return cache.get(id)!;
  let found: LighterVersion | null = null;
  const raw = (lighter_versions as Record<string, unknown>)[id];
  const base = (recipes as Record<string, unknown>)[id];
  if (raw && base) {
    try {
      const recipe = parse_recipe(raw);
      const regular = built_facts(parse_recipe(base))?.nutrition?.per_serving;
      const lighter = built_facts(recipe)?.nutrition?.per_serving;
      if (regular && lighter && is_meaningfully_lighter(regular, lighter)) found = { recipe, regular, lighter };
    } catch {
      found = null;
    }
  }
  cache.set(id, found);
  return found;
}

/** Whether a dish has a lighter version to offer. */
export const has_lighter = (id: string | null | undefined): boolean => bundled_lighter(id) !== null;
