// Protein, fiber and fruit and veg for one log entry: a recipe portion from the numbers kept when it was logged (or
// the recipe's build numbers), a typed entry from its estimate. null where unknown, never zero.
import { health_facts } from "../health/facts";
import { extra_totals, fruit_veg_servings, type DayExtras, type ExtraTotals } from "../health/logFacts";
import type { Kind, Recipe } from "../recipes/types";
import type { LogEntry } from "./portionLog";

const NONE: DayExtras = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
const times = (n: number | null | undefined, amount: number) => (n == null ? null : Math.round(n * amount * 10) / 10);

function portion_extras(recipe: Recipe, kind: Kind, amount: number, kept?: { protein_g: number | null; fiber_g: number | null }) {
  const facts = health_facts(recipe, kind);
  const per = kept ?? facts.per_serving;
  return {
    protein_g: times(per?.protein_g, amount),
    fiber_g: times(per?.fiber_g, amount),
    fruit_veg_servings: times(fruit_veg_servings(facts.veg_g, facts.fruit_g), amount),
  };
}

export function entry_extras(entry: LogEntry): DayExtras {
  if (entry.manual) return entry.extras ?? NONE;
  return portion_extras(entry.recipe, entry.kind, entry.amount, entry.nutrition?.per_serving);
}

/** One serving of a recipe. */
export const serving_extras = (recipe: Recipe, kind: Kind): DayExtras => portion_extras(recipe, kind, 1);

export const day_extras = (entries: readonly LogEntry[]): ExtraTotals => extra_totals(entries.map(entry_extras));
