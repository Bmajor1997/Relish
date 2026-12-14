// Protein, carbs, fat, sugar, fiber, saturated fat, sodium and fruit and veg for one log entry: a recipe portion from the numbers kept when it was logged (or
// the recipe's build numbers), a typed entry from its estimate. null where unknown, never zero.
import { alcohol_grams } from "../health/drinks";
import { health_facts } from "../health/facts";
import { ALCOHOL_CALORIES_PER_G } from "../health/rules";
import {
  EXTRA_KEYS,
  MAIN_EXTRAS,
  MORE_EXTRAS,
  extra_part,
  extra_totals,
  fruit_veg_servings,
  grams_text,
  type DayExtras,
  type ExtraKey,
  type ExtraTotals,
} from "../health/logFacts";
import type { Kind, Recipe } from "../recipes/types";
import type { LogEntry, LoggedNutrition } from "./portionLog";

const NONE: DayExtras = { protein_g: null, fiber_g: null, fruit_veg_servings: null };
/** The nutrients a recipe's build numbers carry, as the log names them. */
const FROM_NUTRITION = ["protein_g", "carbs_g", "fat_g", "sugar_g", "fiber_g", "saturated_fat_g", "sodium_mg"] as const;
const times = (n: number | null | undefined, amount: number) => (n == null ? null : Math.round(n * amount * 10) / 10);

function portion_extras(recipe: Recipe, kind: Kind, amount: number, kept?: LoggedNutrition) {
  const facts = health_facts(recipe, kind);
  const per = kept?.per_serving ?? facts.per_serving;
  // Minimums are incomplete, so they cannot become unqualified daily totals or weekly averages.
  const minimums = kept?.at_least ?? facts.at_least;
  const out: DayExtras = { ...NONE, fruit_veg_servings: times(fruit_veg_servings(facts.veg_g, facts.fruit_g), amount) };
  for (const key of FROM_NUTRITION) out[key] = minimums.includes(key) ? null : times(per?.[key], amount);
  return out;
}

export function entry_extras(entry: LogEntry): DayExtras {
  if (entry.manual) return entry.extras ?? NONE;
  return portion_extras(entry.recipe, entry.kind, entry.amount, entry.nutrition);
}

/** "About 20 g protein · 4 g fiber · 2 servings of fruit and veg", for where calories are hidden; null when unknown. */
export function extras_summary(e: DayExtras): string | null {
  const parts = [
    e.protein_g === null ? null : `${Math.round(e.protein_g)} g protein`,
    e.fiber_g === null ? null : `${Math.round(e.fiber_g)} g fiber`,
    e.fruit_veg_servings === null
      ? null
      : `${Math.round(e.fruit_veg_servings * 2) / 2} serving${Math.round(e.fruit_veg_servings * 2) / 2 === 1 ? "" : "s"} of fruit and veg`,
  ].filter((p): p is string => p !== null);
  return parts.length ? `About ${parts.join(" · ")}` : null;
}

/**
 * Calories from the alcohol in a logged drink from Relish's recipes (grams of pure alcohol × 7 × drinks logged), or 0
 * for meals, alcohol-free drinks, typed entries and drinks whose strength isn't known (their calories stay "Other").
 */
export function entry_alcohol_calories(entry: LogEntry): number {
  if (entry.manual) return Math.max(0, entry.extras?.alcohol_g ?? 0) * ALCOHOL_CALORIES_PER_G;
  if (entry.kind !== "cocktail") return 0;
  const alcohol = alcohol_grams(entry.recipe);
  return alcohol === "none" || alcohol.grams === null ? 0 : alcohol.grams * ALCOHOL_CALORIES_PER_G * entry.amount;
}

/** One serving of a recipe. */
export const serving_extras = (recipe: Recipe, kind: Kind): DayExtras => portion_extras(recipe, kind, 1);

export const day_extras = (entries: readonly LogEntry[]): ExtraTotals => extra_totals(entries.map(entry_extras));

/** The extras an estimate item can carry, copied from a stored entry or a recipe serving; unknown ones are left out. */
export function stored_extras(extras: DayExtras | null): Partial<Record<ExtraKey | "alcohol_g", number | null>> {
  if (!extras) return {};
  const out: Partial<Record<ExtraKey | "alcohol_g", number | null>> = {};
  for (const key of [...EXTRA_KEYS, "alcohol_g"] as const) if (extras[key] !== undefined) out[key] = extras[key];
  return out;
}

/**
 * One entry's (or one estimate's) nutrition as two short lines: "Protein 13 g · Carbs <1 g · Fat 10 g", then
 * "Sugar <1 g · Fiber 0 g · Saturated fat 3 g · Sodium 142 mg · Fruit and veg 0 servings", with "Alcohol 14 g" for a
 * drink. A nutrient the estimate doesn't know reads "—" (spoken "not known"), never 0.
 */
export function estimate_nutrient_parts(extras: DayExtras, drink = false) {
  const totals = extra_totals([extras]);
  const main = MAIN_EXTRAS.map((key) => extra_part(totals, key));
  const more = MORE_EXTRAS.map((key) => extra_part(totals, key));
  const alcohol = extras.alcohol_g;
  if (drink || (typeof alcohol === "number" && alcohol > 0))
    more.push(
      typeof alcohol === "number" && Number.isFinite(alcohol)
        ? {
            key: "alcohol_g",
            label: "Alcohol",
            value: `${grams_text(alcohol)} g`,
            spoken: `${grams_text(alcohol) === "<1" ? "less than 1" : grams_text(alcohol)} grams`,
          }
        : { key: "alcohol_g", label: "Alcohol", value: "—", spoken: "not known" },
    );
  const line = (parts: typeof main) => parts.map((part) => `${part.label} ${part.value}`).join(" · ");
  const said = (parts: typeof main) => parts.map((part) => `${part.label} ${part.spoken}`).join(", ");
  return { main: line(main), main_spoken: said(main), more: line(more), more_spoken: said(more), parts: [...main, ...more] };
}
