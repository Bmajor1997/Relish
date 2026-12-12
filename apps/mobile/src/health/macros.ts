// The Log's colored calorie bar: today's calories split by where they came from (protein and carbs at 4 calories a
// gram, fat at 9, alcohol at 7 for drinks from Relish's recipes, and "Other" for calories whose source isn't known,
// such as an estimate without macros),
// its legend, and the one sentence a screen reader hears for it. Pure functions, so the numbers are tested on their own.
import { CALORIES_PER_G } from "./rules";
import { extra_of, extra_part, type DayExtras, type ExtraTotals } from "./logFacts";

export type MacroKey = "protein" | "carbs" | "fat" | "alcohol" | "other";
export const MACRO_KEYS: readonly MacroKey[] = ["protein", "carbs", "fat", "alcohol", "other"];
export const MACRO_LABELS: Record<MacroKey, string> = {
  protein: "Protein",
  carbs: "Carbs",
  fat: "Fat",
  alcohol: "Alcohol",
  other: "Other",
};

export type MacroCalories = Record<MacroKey, number>;

/**
 * One entry's calories by source. Unknown macros count as nothing, so their share lands in Other. When the macros add
 * up to more than the entry's calories (rounding, or a label that disagrees with itself), they're scaled down to fit,
 * so the sections always add up to exactly the calories logged. `alcohol_calories` (a drink's pure alcohol × 7) takes
 * what's left after the macros, never more, and the rest is Other.
 */
export function entry_macro_calories(calories: number, extras: DayExtras, alcohol_calories = 0): MacroCalories {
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
  const left = Math.max(0, calories - protein - carbs - fat);
  const alcohol = Math.min(left, Math.max(0, alcohol_calories));
  const other = left - alcohol;
  // Floating-point leftovers from the scaling aren't calories.
  return { protein, carbs, fat, alcohol, other: other > 1e-6 ? other : 0 };
}

export type BarSection = { key: MacroKey; label: string; calories: number; /** Of the whole bar, 0 to 1. */ width: number };

/**
 * The bar's sections for a day. Entries without calories add nothing (the bar shows calories). The filled length is
 * calories ÷ goal, capped at the full bar when over the goal: then every section shrinks in step, keeping its share.
 */
export function macro_sections(
  items: readonly { calories: number | null; extras: DayExtras; alcohol_calories?: number }[],
  goal: number | null | undefined,
): { total: number; sections: BarSection[] } {
  const sum: MacroCalories = { protein: 0, carbs: 0, fat: 0, alcohol: 0, other: 0 };
  for (const item of items) {
    if (item.calories === null || item.calories <= 0) continue;
    const parts = entry_macro_calories(item.calories, item.extras, item.alcohol_calories);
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

export type LegendItem = {
  key: MacroKey;
  label: string;
  value: string;
  spoken: string;
  /** This color's share of the calories eaten, as a whole percent ("22%"); only where calories are shown. */
  share?: string;
};

/**
 * Where each colored arc of the Log's ring starts and ends, as fractions of the ring (0 at the top, clockwise). The
 * arcs follow each other with no gap: each starts where the last one ended, so their lengths are the sections' widths.
 */
export function ring_arcs(sections: readonly BarSection[]): { key: MacroKey; start: number; end: number }[] {
  let at = 0;
  return sections.map((section) => {
    const start = at;
    at = Math.min(1, at + section.width);
    return { key: section.key, start, end: at };
  });
}

/**
 * Each legend item's share of the calories eaten ("22%"), from the ring's sections, so the numbers match the colors.
 * Shares are rounded to whole percents; an item with no calories (a macro not known today) gets none.
 */
export function with_shares(legend: readonly LegendItem[], sections: readonly BarSection[], total: number): LegendItem[] {
  return legend.map((item) => {
    const calories = sections.find((section) => section.key === item.key)?.calories ?? 0;
    return total > 0 && calories > 0 ? { ...item, share: `${Math.round((calories / total) * 100)}%` } : item;
  });
}

/** "74%" of the daily goal for the ring's center; over the goal it keeps counting ("112%"). */
export function goal_percent(total: number, goal: number): string {
  return `${goal > 0 ? Math.round((total / goal) * 100) : 0}%`;
}

/**
 * "Protein 34 g", "Carbs 81 g", "Fat 31 g", then "Alcohol 147 cal" for drinks with alcohol and "Other 120 cal" when
 * some calories' source isn't known (so every colored section has a name). A macro nothing logged today knows shows
 * "—" (read as "not known").
 */
export function macro_legend(totals: ExtraTotals, other_calories = 0, show_calories = true, alcohol_calories = 0): LegendItem[] {
  const items: LegendItem[] = (["protein", "carbs", "fat"] as const).map((key) => {
    const part = extra_part(totals, `${key}_g`);
    return { key, label: part.label, value: part.value, spoken: part.spoken };
  });
  if (show_calories && alcohol_calories > 0)
    items.push({
      key: "alcohol",
      label: "Alcohol",
      value: `${alcohol_calories.toLocaleString("en-US")} cal`,
      spoken: `${alcohol_calories.toLocaleString("en-US")} calories from alcohol`,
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
