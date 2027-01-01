// Tonight's pick with health goals: the day's own pairing, or one of the next two in the list when it matches more of
// the person's goals. With no goals it is always the day's own pairing.
import { bundled_recipe } from "../recipes/bundled";
import { curated_non_alcoholic } from "../recipes/curatedVersions";
import { ALL_PAIRINGS, tonights_pick, type Pairing } from "../recipes/shelves";
import { ingredient_key } from "../planner/ingredientNames";
import { match_recipe } from "../planner/pantryMatch";
import type { Recipe } from "../recipes/types";
import { bundled_lighter } from "./lighterVersion";
import { health_facts } from "./facts";
import { goal_score, type HealthGoal } from "./goals";
import { suggest_alcohol_free } from "./pairing";

/** How many pairings, from the day's own, the goals may choose between. */
const GOAL_WINDOW = 3;

/** Picks among the day's pairing and the next ones by `score`; the earliest wins a tie, so no goals means no change. */
export function pick_with_goals(day: number, score: (pairing: Pairing) => number, pairings: readonly Pairing[] = ALL_PAIRINGS): Pairing {
  const start = (((day % pairings.length) + pairings.length) % pairings.length) as number;
  let best = pairings[start];
  let best_score = score(best);
  for (let i = 1; i < Math.min(GOAL_WINDOW, pairings.length); i++) {
    const next = pairings[(start + i) % pairings.length];
    const s = score(next);
    if (s > best_score) {
      best = next;
      best_score = s;
    }
  }
  return best;
}

export function pairing_score(pairing: Pairing, goals: readonly HealthGoal[]): number {
  if (!goals.length) return 0;
  return [pairing.meal, pairing.drink].reduce((n, dish) => {
    const recipe = bundled_recipe(dish);
    return n + (recipe ? goal_score(health_facts(recipe, dish.kind), goals) : 0);
  }, 0);
}

export type TonightPairing = Pairing & {
  pantry_drink?: { recipe: Recipe; lighter: "alcohol-free" | null };
};

/** Prefer a curated pairing with a drink the pantry covers, using the usual recommendation as a fallback. */
export function tonights_pick_for(day: number, goals: readonly HealthGoal[], pantry: readonly string[] = []): TonightPairing {
  if (pantry.length) {
    const keys = new Map(pantry.map((name) => [ingredient_key(name), name]));
    const alcohol_free_night = suggest_alcohol_free(day, goals);
    const candidates = ALL_PAIRINGS.flatMap((pairing): TonightPairing[] => {
      const drink = bundled_recipe(pairing.drink);
      if (!drink) return [];
      const alcohol_free = curated_non_alcoholic(drink);
      const options = [
        ...(!alcohol_free_night || drink.cocktail?.alcoholic === false ? [{ recipe: drink, lighter: null }] : []),
        ...(alcohol_free ? [{ recipe: alcohol_free, lighter: "alcohol-free" as const }] : []),
      ];
      const ready = options.find(({ recipe }) => {
        const { have, maybe, missing } = match_recipe({ kind: "cocktail", recipe }, keys);
        return have.length > 0 && !maybe.length && !missing.length;
      });
      return ready ? [{ ...pairing, pantry_drink: ready }] : [];
    });
    if (candidates.length) return pick_with_goals(day, (pairing) => pairing_score(pairing, goals), candidates);
  }
  return goals.length ? pick_with_goals(day, (p) => pairing_score(p, goals)) : tonights_pick(day);
}

/**
 * The drink to suggest tonight: its alcohol-free version on the alcohol-free nights (or a lighter version when it has
 * no alcohol-free one), otherwise the drink itself.
 */
export function tonights_drink(
  drink: Recipe,
  drink_id: string,
  day: number,
  goals: readonly HealthGoal[],
): { recipe: Recipe; lighter: "alcohol-free" | "lighter" | null } {
  if (!suggest_alcohol_free(day, goals)) return { recipe: drink, lighter: null };
  const alcohol_free = curated_non_alcoholic(drink);
  if (alcohol_free) return { recipe: alcohol_free, lighter: "alcohol-free" };
  const lighter = bundled_lighter(drink_id);
  return lighter ? { recipe: lighter.recipe, lighter: "lighter" } : { recipe: drink, lighter: null };
}
