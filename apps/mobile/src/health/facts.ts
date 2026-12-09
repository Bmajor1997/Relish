// What the healthier-choices rules need to know about a recipe, in one small object, so every rule is a pure
// function of plain data and can be tested without the catalog.
import { built_facts, type NutrientKey, type NutrientValues } from "../recipes/nutrition";
import type { Kind, Recipe } from "../recipes/types";
import { is_vegetable_forward } from "../recipes/vegetableForward";

export type HealthFacts = {
  kind: Kind;
  /** Per serving, from the catalog build; null when the recipe has no build numbers. */
  per_serving: NutrientValues | null;
  /** Values that are minimums (something unmeasured would add to them). */
  at_least: readonly NutrientKey[];
  /** Grams of vegetables per serving, or null when not known. */
  veg_g: number | null;
  /** Grams of whole fruit per serving, or null when not known. */
  fruit_g: number | null;
  /** A drink with alcohol in it. Always false for meals. */
  alcoholic: boolean;
  /** Total time, including waiting; null when unknown. */
  minutes: number | null;
  /** Meets the vegetable-forward rule (vegetableForward.ts); counts toward Veggie-packed. */
  plant_forward: boolean;
};

/** A known value, or null. A minimum ("640 mg+") counts as known only where `allow_minimum` is set. */
export function known(facts: HealthFacts, key: NutrientKey, allow_minimum = false): number | null {
  const value = facts.per_serving?.[key];
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  if (!allow_minimum && facts.at_least.includes(key)) return null;
  return value;
}

/** Total time, including mandatory waiting, or null when a part is missing (as Explore counts it). */
function minutes_of(recipe: Recipe): number | null {
  const parts = [recipe.prep_minutes, recipe.cook_minutes, recipe.wait_minutes ?? 0];
  return parts.every((n) => Number.isFinite(n) && n >= 0) ? parts.reduce((a, b) => a + b, 0) : null;
}

const cache = new WeakMap<Recipe, HealthFacts>();

/** The facts for a recipe as written (its own fingerprint, so a version gets its own numbers). */
export function health_facts(recipe: Recipe, kind: Kind): HealthFacts {
  const cached = cache.get(recipe);
  if (cached) return cached;
  const built = built_facts(recipe);
  const plant = built && "per_serving_g" in built.plant ? built.plant : null;
  const facts: HealthFacts = {
    kind,
    per_serving: built?.nutrition?.per_serving ?? null,
    at_least: built?.nutrition?.at_least ?? [],
    veg_g: plant?.veg_per_serving_g ?? null,
    fruit_g: plant?.fruit_per_serving_g ?? null,
    alcoholic: kind === "cocktail" && recipe.cocktail?.alcoholic !== false,
    minutes: minutes_of(recipe),
    plant_forward: kind === "meal" && is_vegetable_forward(recipe, kind),
  };
  cache.set(recipe, facts);
  return facts;
}
