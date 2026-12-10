// The log's extra totals (protein, fiber, fruit and veg, water) and its Monday-to-Sunday look-back. Plain facts: no
// scores, grades or streaks.
import { CALORIE_GOAL_MAX, CALORIE_GOAL_MIN, FRUIT_VEG_SERVING_G } from "./rules";

/** The per-item extras an entry can carry, all per the whole portion logged. null means not known. */
export type DayExtras = { protein_g: number | null; fiber_g: number | null; fruit_veg_servings: number | null };
export type ExtraTotals = {
  entries: number;
  protein_g: number;
  fiber_g: number;
  fruit_veg_servings: number;
  missing: number;
  known: Record<keyof DayExtras, number>;
};

/** Fruit and veg servings in a serving of a recipe, from its grams of vegetables and whole fruit (80 g a serving). */
export function fruit_veg_servings(veg_g: number | null, fruit_g: number | null): number | null {
  if (veg_g === null && fruit_g === null) return null;
  return Math.round((((veg_g ?? 0) + (fruit_g ?? 0)) / FRUIT_VEG_SERVING_G) * 10) / 10;
}

/** Adds up the extras; an entry without a value counts as missing, never as zero. */
export function extra_totals(items: readonly DayExtras[]): ExtraTotals {
  const out: ExtraTotals = {
    entries: items.length,
    protein_g: 0,
    fiber_g: 0,
    fruit_veg_servings: 0,
    missing: 0,
    known: { protein_g: 0, fiber_g: 0, fruit_veg_servings: 0 },
  };
  for (const item of items) {
    if (item.protein_g === null && item.fiber_g === null && item.fruit_veg_servings === null) out.missing += 1;
    for (const key of ["protein_g", "fiber_g", "fruit_veg_servings"] as const) if (item[key] !== null) out.known[key] += 1;
    out.protein_g += item.protein_g ?? 0;
    out.fiber_g += item.fiber_g ?? 0;
    out.fruit_veg_servings += item.fruit_veg_servings ?? 0;
  }
  return out;
}

/**
 * "Protein 42 g · Fiber 18 g · Fruit and veg 3½ servings · Water 4 glasses (32 fl oz)", as separate parts. `water_fl_oz`
 * is the day's recorded volume (each glass at the size it was logged at), never glasses times today's glass size.
 */
export function extras_parts(
  totals: ExtraTotals,
  water_glasses: number,
  water_fl_oz?: number,
): { key: string; label: string; value: string }[] {
  const value_for = (key: keyof DayExtras, value: string) => {
    if (totals.entries > 0 && totals.known[key] === 0) return "Unknown";
    return totals.known[key] < totals.entries ? `At least ${value} (partial)` : value;
  };
  const servings = Math.round(totals.fruit_veg_servings * 2) / 2;
  return [
    { key: "protein", label: "Protein", value: value_for("protein_g", `${Math.round(totals.protein_g)} g`) },
    { key: "fiber", label: "Fiber", value: value_for("fiber_g", `${Math.round(totals.fiber_g)} g`) },
    { key: "fruit-veg", label: "Fruit and veg", value: value_for("fruit_veg_servings", `${servings} serving${servings === 1 ? "" : "s"}`) },
    {
      key: "water",
      label: "Water",
      value: `${water_glasses} glass${water_glasses === 1 ? "" : "es"}${water_fl_oz && water_glasses ? ` (${water_fl_oz} fl oz)` : ""}`,
    },
  ];
}

/** The local day keys, Monday to Sunday, of the week that holds `today`. */
export function monday_to_sunday(today: Date): string[] {
  const back = (today.getDay() + 6) % 7;
  const p = (n: number) => String(n).padStart(2, "0");
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back + i);
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  });
}

export type DaySummary = { day: string; entries: number; calories: number | null; extras: ExtraTotals; water: number };

/**
 * The week's look-back as plain sentences, Monday to Sunday so far. Days with nothing logged aren't counted in the
 * averages. Calories only when they are shown. Empty when nothing was logged this week.
 */
export function week_look_back(days: readonly DaySummary[], show_calories = true): string[] {
  const logged = days.filter((d) => d.entries > 0 || d.water > 0);
  if (!logged.length) return [];
  const with_food = days.filter((d) => d.entries > 0);
  const sum = (pick: (d: DaySummary) => number) => days.reduce((n, d) => n + pick(d), 0);
  const qualification = (count: number) =>
    count < with_food.length ? ` (${count} of ${with_food.length} logged days with complete details)` : "";
  const facts = [`You logged something on ${logged.length} of ${days.length} day${days.length === 1 ? "" : "s"}.`];
  if (with_food.length) {
    const calories = with_food.filter((d) => d.calories !== null);
    if (show_calories && calories.length)
      facts.push(
        `Calories: about ${Math.round(calories.reduce((n, d) => n + (d.calories ?? 0), 0) / calories.length).toLocaleString("en-US")} a day${qualification(calories.length)}.`,
      );
    for (const [key, label, unit] of [
      ["protein_g", "Protein", "g"],
      ["fiber_g", "Fiber", "g"],
      ["fruit_veg_servings", "Fruit and veg", "serving"],
    ] as const) {
      const measured = with_food.filter((day) => day.extras.known[key] === day.entries);
      if (!measured.length) continue;
      const average = measured.reduce((total, day) => total + day.extras[key], 0) / measured.length;
      const value = key === "fruit_veg_servings" ? Math.round(average * 2) / 2 : Math.round(average);
      facts.push(`${label}: about ${value} ${unit}${unit === "serving" && value !== 1 ? "s" : ""} a day${qualification(measured.length)}.`);
    }
  }
  const water = sum((d) => d.water);
  if (water) facts.push(`Water: ${water} glass${water === 1 ? "" : "es"} in all.`);
  return facts;
}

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
