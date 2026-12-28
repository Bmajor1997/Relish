// The log's extra totals (protein, carbs, fat, sugar, fiber, saturated fat, sodium, fruit, vegetables, water) and its
// Monday-to-Sunday look-back. Plain facts: no
// scores, grades or streaks.
import { CALORIE_GOAL_MAX, CALORIE_GOAL_MIN, FRUIT_VEG_SERVING_G } from "./rules";

/** Every nutrient a log entry can carry beyond calories, all per the whole portion logged. */
export const EXTRA_KEYS = [
  "protein_g",
  "carbs_g",
  "fat_g",
  "sugar_g",
  "fiber_g",
  "saturated_fat_g",
  "sodium_mg",
  "fruit_servings",
  "veg_servings",
  "juice_servings",
] as const;
export type ExtraKey = (typeof EXTRA_KEYS)[number];
/**
 * The per-item extras. null (or, for the nutrients added later, missing) means not known, never zero. Entries saved
 * before carbs, fat, sugar, saturated fat and sodium were tracked simply don't have them, and entries saved when fruit and
 * vegetables were one combined number have neither (that number can't be split, so it reads as not known).
 */
export type DayExtras = {
  alcohol_g?: number | null;
  protein_g: number | null;
  fiber_g: number | null;
} & Partial<Record<Exclude<ExtraKey, "protein_g" | "fiber_g">, number | null>>;
export type ExtraTotals = Record<ExtraKey, number> & {
  entries: number;
  /** Entries that know none of the extras. */
  missing: number;
  /** How many entries know each one. */
  known: Record<ExtraKey, number>;
};

/** One extra of an entry: its number, or null when not known. */
export const extra_of = (item: DayExtras, key: ExtraKey): number | null => {
  const value = item[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** Fruit, or vegetable, servings in a serving of a recipe, from its grams of whole fruit or of vegetables (80 g a serving). */
export function produce_servings(grams: number | null): number | null {
  return grams === null ? null : Math.round((grams / FRUIT_VEG_SERVING_G) * 10) / 10;
}
/** Servings are shown to the nearest half. */
const SERVING_KEYS: readonly ExtraKey[] = ["fruit_servings", "veg_servings", "juice_servings"];

const zeros = () => Object.fromEntries(EXTRA_KEYS.map((key) => [key, 0])) as Record<ExtraKey, number>;

/**
 * 100% fruit juice counts toward fruit, but only once a day however much is drunk: a glass (150 ml, about 5 fl oz, or
 * more) is one fruit serving, a smaller glass part of one (USDA MyPlate counts 100% juice as fruit; the NHS and the
 * 2025-2030 Dietary Guidelines say to limit it, and the NHS counts it as one portion a day at most).
 */
export const JUICE_SERVINGS_PER_DAY = 1;

/**
 * Adds up one day's extras; an entry without a value counts as missing, never as zero. Fruit includes that day's
 * 100% fruit juice, up to one serving.
 */
export function extra_totals(items: readonly DayExtras[]): ExtraTotals {
  const out: ExtraTotals = { ...zeros(), entries: items.length, missing: 0, known: zeros() };
  for (const item of items) {
    if (EXTRA_KEYS.every((key) => extra_of(item, key) === null)) out.missing += 1;
    for (const key of EXTRA_KEYS) {
      const value = extra_of(item, key);
      if (value === null) continue;
      out.known[key] += 1;
      out[key] += value;
    }
  }
  if (out.known.juice_servings > 0) {
    out.fruit_servings += Math.min(JUICE_SERVINGS_PER_DAY, out.juice_servings);
  }
  return out;
}

/** A nutrient's name and unit as the Log shows it, and how a screen reader says the unit. */
export const EXTRA_LABELS: Record<ExtraKey, { label: string; unit: string; spoken: string }> = {
  protein_g: { label: "Protein", unit: "g", spoken: "grams" },
  carbs_g: { label: "Carbs", unit: "g", spoken: "grams" },
  fat_g: { label: "Fat", unit: "g", spoken: "grams" },
  sugar_g: { label: "Sugar", unit: "g", spoken: "grams" },
  fiber_g: { label: "Fiber", unit: "g", spoken: "grams" },
  saturated_fat_g: { label: "Saturated fat", unit: "g", spoken: "grams" },
  sodium_mg: { label: "Sodium", unit: "mg", spoken: "milligrams" },
  fruit_servings: { label: "Fruit", unit: "serving", spoken: "serving" },
  veg_servings: { label: "Vegetables", unit: "serving", spoken: "serving" },
  juice_servings: { label: "Fruit juice", unit: "serving", spoken: "serving" },
};

/** One shown nutrient: `value` on screen, `spoken` for screen readers ("—" is read as "not known"). */
export type ExtraPart = { key: string; label: string; value: string; spoken: string };

/**
 * Grams the way nutrition labels show them, everywhere in the app: whole grams, and "<1" for more than nothing but
 * under a gram (so 0.1 g of protein is neither "0" nor a precise-looking "0.1").
 */
export function grams_text(grams: number): string {
  return grams > 0 && grams < 1 ? "<1" : Math.round(grams).toLocaleString("en-US");
}

/** Shown when nothing logged today has a number for a nutrient, in place of a misleading "0 g". */
export const NOT_KNOWN_MARK = "—";

/**
 * A day's total for one nutrient. Nothing logged that knows it (including nothing logged yet) shows "—", read as
 * "not known"; some entries without it make it a minimum.
 */
export function extra_part(totals: ExtraTotals, key: ExtraKey): ExtraPart {
  const { label, unit, spoken } = EXTRA_LABELS[key];
  // Juice contributes a minimum but cannot establish how much whole fruit was present.
  if (totals.known[key] === 0 && !(key === "fruit_servings" && totals.juice_servings > 0))
    return { key, label, value: NOT_KNOWN_MARK, spoken: "not known" };
  const amount = SERVING_KEYS.includes(key) ? Math.round(totals[key] * 2) / 2 : Math.round(totals[key]);
  const under_a_gram = unit === "g" && grams_text(totals[key]) === "<1";
  const plural = unit === "serving" && amount !== 1 ? "s" : "";
  const shown = `${under_a_gram ? "<1" : amount.toLocaleString("en-US")} ${unit}${plural}`;
  // "1 gram", "2 grams", "1 serving", "2 servings", "less than 1 gram".
  const spoken_unit = amount === 1 || under_a_gram ? spoken.replace(/s$/, "") : spoken.endsWith("s") ? spoken : `${spoken}s`;
  const said = under_a_gram ? `less than 1 ${spoken_unit}` : `${amount.toLocaleString("en-US")} ${spoken_unit}`;
  return totals.known[key] < totals.entries
    ? { key, label, value: `At least ${shown} (partial)`, spoken: `at least ${said}, partial` }
    : { key, label, value: shown, spoken: said };
}

/** "Water 4 glasses (32 fl oz)": the day's recorded volume, each glass at the size it was logged at. */
export function water_part(water_glasses: number, water_fl_oz?: number): ExtraPart {
  const value = `${water_glasses} glass${water_glasses === 1 ? "" : "es"}${water_fl_oz && water_glasses ? ` (${water_fl_oz} fl oz)` : ""}`;
  return { key: "water", label: "Water", value, spoken: value.replace("fl oz", "fluid ounces") };
}

/** The Today card's main numbers: Protein, Carbs and Fat. */
export const MAIN_EXTRAS = ["protein_g", "carbs_g", "fat_g"] as const satisfies readonly ExtraKey[];
/** "Show all nutrition": the rest, in this order, then water. */
export const MORE_EXTRAS = [
  "sugar_g",
  "fiber_g",
  "saturated_fat_g",
  "sodium_mg",
  "fruit_servings",
  "veg_servings",
] as const satisfies readonly ExtraKey[];

/** "Protein 34 g", "Carbs 81 g", "Fat 31 g". */
export const main_parts = (totals: ExtraTotals): ExtraPart[] => MAIN_EXTRAS.map((key) => extra_part(totals, key));

/** Sugar, Fiber, Saturated fat, Sodium, Fruit, Vegetables and Water, for "Show all nutrition". */
export const more_parts = (totals: ExtraTotals, water_glasses: number, water_fl_oz?: number): ExtraPart[] => [
  ...MORE_EXTRAS.map((key) => extra_part(totals, key)),
  water_part(water_glasses, water_fl_oz),
];

export const LOW_GOAL_MESSAGE = "For a goal under 1,200 calories, it's best to talk with a doctor or dietitian.";
export const HIGH_GOAL_MESSAGE = `Choose a goal of ${CALORIE_GOAL_MAX.toLocaleString("en-US")} calories or less.`;

/** A new daily calorie goal: accepted between 1,200 and 6,000; otherwise the last valid goal stays, with a note. */
export function check_calorie_goal(value: number): { ok: true; goal: number } | { ok: false; message: string } {
  if (!Number.isFinite(value)) return { ok: false, message: "Type a number of calories." };
  const goal = Math.round(value);
  if (goal < CALORIE_GOAL_MIN) return { ok: false, message: LOW_GOAL_MESSAGE };
  if (goal > CALORIE_GOAL_MAX) return { ok: false, message: HIGH_GOAL_MESSAGE };
  return { ok: true, goal };
}

const n = (value: number) => value.toLocaleString("en-US");

/** The daily calorie goal, kept with the log for each account; null means none set. */
export type CalorieGoals = { daily: number | null };
export const NO_GOALS: CalorieGoals = { daily: null };

/**
 * An older weekly goal (Monday to Sunday) as a daily one: weekly ÷ 7, rounded to the nearest 10, kept within the daily
 * bounds (1,200 to 6,000). Null for anything that isn't a positive number.
 */
export function daily_from_weekly(weekly: unknown): number | null {
  if (typeof weekly !== "number" || !Number.isFinite(weekly) || weekly <= 0) return null;
  return Math.min(CALORIE_GOAL_MAX, Math.max(CALORIE_GOAL_MIN, Math.round(weekly / 70) * 10));
}

/** The daily goal the Log tracks, or null when none is set. */
export function tracked_goal(goals: CalorieGoals | null | undefined): number | null {
  return goals?.daily ?? null;
}

/** "2,000 to go", or "150 over" once past the goal. */
export function goal_remainder_text(total: number, goal: number): string {
  const left = goal - total;
  return left >= 0 ? `${n(left)} to go` : `${n(-left)} over`;
}

/** "On target" means at or under the goal, or within 10% over it: a plain fact, never a grade. */
export const on_target = (calories: number, goal: number) => calories <= goal * 1.1;
