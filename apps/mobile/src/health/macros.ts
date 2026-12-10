// The Log's colored calorie bar: today's calories split by where they came from (protein and carbs at 4 calories a
// gram, fat at 9, and "Other" for calories whose source isn't known, such as alcohol or an estimate without macros),
// its legend, and the one sentence a screen reader hears for it. Pure functions, so the numbers are tested on their own.
import { CALORIES_PER_G } from "./rules";
import { extra_of, extra_part, type DayExtras, type ExtraTotals } from "./logFacts";

export type MacroKey = "protein" | "carbs" | "fat" | "other";
export const MACRO_KEYS: readonly MacroKey[] = ["protein", "carbs", "fat", "other"];
export const MACRO_LABELS: Record<MacroKey, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat", other: "Other" };

export type MacroCalories = Record<MacroKey, number>;

/**
 * One entry's calories by source. Unknown macros count as nothing, so their share lands in Other. When the macros add
 * up to more than the entry's calories (rounding, or a label that disagrees with itself), they're scaled down to fit,
 * so the sections always add up to exactly the calories logged.
 */
export function entry_macro_calories(calories: number, extras: DayExtras): MacroCalories {
  const raw = {
    protein: (extra_of(extras, "protein_g") ?? 0) * CALORIES_PER_G.protein_g,
    carbs: (extra_of(extras, "carbs_g") ?? 0) * CALORIES_PER_G.carbs_g,
    fat: (extra_of(extras, "fat_g") ?? 0) * CALORIES_PER_G.fat_g,
  };
  const from_macros = raw.protein + raw.carbs + raw.fat;
  const scale = calories > 0 && from_macros > calories ? calories / from_macros : calories > 0 ? 1 : 0;
  const protein = raw.protein * scale;
  const carbs = raw.carbs * scale;
  const fat = raw.fat * scale;
  const other = calories - protein - carbs - fat;
  // Floating-point leftovers from the scaling aren't calories.
  return { protein, carbs, fat, other: other > 1e-6 ? other : 0 };
}

export type BarSection = { key: MacroKey; label: string; calories: number; /** Of the whole bar, 0 to 1. */ width: number };

/**
 * The bar's sections for a day. Entries without calories add nothing (the bar shows calories). The filled length is
 * calories ÷ goal, capped at the full bar when over the goal: then every section shrinks in step, keeping its share.
 */
export function macro_sections(
  items: readonly { calories: number | null; extras: DayExtras }[],
  goal: number | null | undefined,
): { total: number; sections: BarSection[] } {
  const sum: MacroCalories = { protein: 0, carbs: 0, fat: 0, other: 0 };
  for (const item of items) {
    if (item.calories === null || item.calories <= 0) continue;
    const parts = entry_macro_calories(item.calories, item.extras);
    for (const key of MACRO_KEYS) sum[key] += parts[key];
  }
  const total = MACRO_KEYS.reduce((n, key) => n + sum[key], 0);
  const full = goal && goal > 0 ? Math.max(goal, total) : total;
  const sections = MACRO_KEYS.filter((key) => sum[key] > 0.5).map((key) => ({
    key,
    label: MACRO_LABELS[key],
    calories: Math.round(sum[key]),
    width: full > 0 ? sum[key] / full : 0,
  }));
  return { total: Math.round(total), sections };
}

export type LegendItem = { key: MacroKey; label: string; value: string; spoken: string };

/**
 * "Protein 34 g", "Carbs 81 g", "Fat 31 g", and "Other 120 cal" when some calories' source isn't known (so the gray
 * section has a name too). A macro nothing logged today knows shows "—" (read as "not known").
 */
export function macro_legend(totals: ExtraTotals, other_calories = 0, show_calories = true): LegendItem[] {
  const items: LegendItem[] = (["protein", "carbs", "fat"] as const).map((key) => {
    const part = extra_part(totals, `${key}_g`);
    return { key, label: part.label, value: part.value, spoken: part.spoken };
  });
  if (show_calories && other_calories > 0)
    items.push({
      key: "other",
      label: "Other",
      value: `${other_calories.toLocaleString("en-US")} cal`,
      spoken: `${other_calories.toLocaleString("en-US")} calories from other or unknown sources`,
    });
  return items;
}

/** What a screen reader hears for the bar: "477 of 2,000 calories. Protein 34 grams, carbs 81 grams, fat 31 grams." */
export function bar_summary(total: number, goal: number | null | undefined, legend: readonly LegendItem[]): string {
  const calories = goal
    ? `${total.toLocaleString("en-US")} of ${goal.toLocaleString("en-US")} calories`
    : `${total.toLocaleString("en-US")} calories`;
  const over = goal && total > goal ? `, ${(total - goal).toLocaleString("en-US")} over` : "";
  const macros = legend.map((item) => `${item.label.toLowerCase()} ${item.spoken}`).join(", ");
  const sentence = macros.charAt(0).toUpperCase() + macros.slice(1);
  return `${calories}${over}. ${sentence}.`;
}
