// Tonight's pick with health goals: the day's own pairing, or one of the next two in the list when it matches more of
// the person's goals. With no goals it is always the day's own pairing.
import { bundled_recipe } from "../recipes/bundled";
import { curated_non_alcoholic } from "../recipes/curatedVersions";
import { ALL_PAIRINGS, tonights_pick, type Pairing } from "../recipes/shelves";
import type { Recipe } from "../recipes/types";
import { health_facts } from "./facts";
import { goal_score, type HealthGoal } from "./goals";
import { drink_for_night, everyday_nights_before, type TonightDrink } from "./pairing";
import { pantry_choices, type PantryPairing } from "./pantryDrinks";

/** How many pairings, from the day's own, the goals may choose between. */
const GOAL_WINDOW = 3;

/** Picks among the day's pairing and the next ones by `score`; the earliest wins a tie, so no goals means no change. */
export function pick_with_goals<P extends Pairing>(day: number, score: (pairing: P) => number, pairings: readonly P[]): P {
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

/**
 * Tonight's pairing for these goals. On a night for an everyday drink, something to drink in the `pantry` comes first,
 * with a meal that goes with it; with several, they take turns.
 */
export function tonights_pick_for(day: number, goals: readonly HealthGoal[], pantry: readonly string[] = []): Pairing | PantryPairing {
  const choices = drink_for_night(day, goals) === "everyday" ? pantry_choices(pantry) : [];
  if (choices.length) {
    const turn = everyday_nights_before(day, goals);
    // Each full round of the drinks moves on to their next meals.
    const meals = choices[turn % choices.length];
    return pick_with_goals(Math.floor(turn / choices.length), (p) => pairing_score(p, goals), meals);
  }
  return goals.length ? pick_with_goals(day, (p) => pairing_score(p, goals), ALL_PAIRINGS) : tonights_pick(day);
}

/** The drink Tonight's pick suggests: what to call it, its recipe and its photo (null until an everyday drink has one). */
export type SuggestedDrink = { id: string; name: string; recipe: Recipe; source: number | null; version: TonightDrink };

/**
 * The drink to suggest tonight (pairing.ts): the meal's everyday drink, its cocktail (`cocktail`, as this person opens
 * it) or that cocktail's alcohol-free version. An alcohol-free night whose cocktail has no such version gets the
 * everyday drink, so it never suggests alcohol.
 */
export function tonights_drink(pairing: Pairing, cocktail: Recipe | null, kind: TonightDrink): SuggestedDrink {
  const { id, name, source } = pairing.drink;
  const alcohol_free = kind === "alcohol-free" && cocktail ? curated_non_alcoholic(cocktail) : null;
  if (alcohol_free) return { id, name, source, recipe: alcohol_free, version: "alcohol-free" };
  if (kind === "cocktail" && cocktail) return { id, name, source, recipe: cocktail, version: "cocktail" };
  return { ...pairing.everyday, version: "everyday" };
}
