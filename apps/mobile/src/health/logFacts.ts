// The log's extra totals (protein, carbs, fat, sugar, fiber, saturated fat, sodium, fruit and veg, water) and its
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
  "fruit_veg_servings",
] as const;
export type ExtraKey = (typeof EXTRA_KEYS)[number];
/**
 * The per-item extras. null (or, for the nutrients added later, missing) means not known, never zero. Entries saved
 * before carbs, fat, sugar, saturated fat and sodium were tracked simply don't have them.
 */
export type DayExtras = {
  alcohol_g?: number | null;
  protein_g: number | null;
  fiber_g: number | null;
  fruit_veg_servings: number | null;
} & Partial<Record<Exclude<ExtraKey, "protein_g" | "fiber_g" | "fruit_veg_servings">, number | null>>;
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

/** Fruit and veg servings in a serving of a recipe, from its grams of vegetables and whole fruit (80 g a serving). */
export function fruit_veg_servings(veg_g: number | null, fruit_g: number | null): number | null {
  if (veg_g === null && fruit_g === null) return null;
  return Math.round((((veg_g ?? 0) + (fruit_g ?? 0)) / FRUIT_VEG_SERVING_G) * 10) / 10;
}

const zeros = () => Object.fromEntries(EXTRA_KEYS.map((key) => [key, 0])) as Record<ExtraKey, number>;

/** Adds up the extras; an entry without a value counts as missing, never as zero. */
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
  fruit_veg_servings: { label: "Fruit and veg", unit: "serving", spoken: "serving" },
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

/**
 * Before a total that only some of the day's entries know ("≥20 g"): a minimum. One footnote under the numbers explains
 * it (PARTIAL_NOTE), instead of "(partial)" after every one. Screen readers hear "at least 20 grams, partial".
 */
export const PARTIAL_MARK = "≥";
export const PARTIAL_NOTE = "≥ Some of today's entries don't say how much, so this is at least the amount.";

/** Shown when nothing logged today has a number for a nutrient, in place of a misleading "0 g". */
export const NOT_KNOWN_MARK = "—";

/**
 * A day's total for one nutrient. Nothing logged that knows it (including nothing logged yet) shows "—", read as
 * "not known"; some entries without it make it a minimum.
 */
export function extra_part(totals: ExtraTotals, key: ExtraKey): ExtraPart {
  const { label, unit, spoken } = EXTRA_LABELS[key];
  if (totals.known[key] === 0) return { key, label, value: NOT_KNOWN_MARK, spoken: "not known" };
  const amount = key === "fruit_veg_servings" ? Math.round(totals[key] * 2) / 2 : Math.round(totals[key]);
  const under_a_gram = unit === "g" && grams_text(totals[key]) === "<1";
  const plural = unit === "serving" && amount !== 1 ? "s" : "";
  const shown = `${under_a_gram ? "<1" : amount.toLocaleString("en-US")} ${unit}${plural}`;
  // "1 gram", "2 grams", "1 serving", "2 servings", "less than 1 gram".
  const spoken_unit = amount === 1 || under_a_gram ? spoken.replace(/s$/, "") : spoken.endsWith("s") ? spoken : `${spoken}s`;
  const said = under_a_gram ? `less than 1 ${spoken_unit}` : `${amount.toLocaleString("en-US")} ${spoken_unit}`;
  return totals.known[key] < totals.entries
    ? { key, label, value: `${PARTIAL_MARK}${shown}`, spoken: `at least ${said}, partial` }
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
  "fruit_veg_servings",
] as const satisfies readonly ExtraKey[];

/** "Protein 34 g", "Carbs 81 g", "Fat 31 g". */
export const main_parts = (totals: ExtraTotals): ExtraPart[] => MAIN_EXTRAS.map((key) => extra_part(totals, key));

/** Sugar, Fiber, Saturated fat, Sodium, Fruit and veg and Water, for "Show all nutrition". */
export const more_parts = (totals: ExtraTotals, water_glasses: number, water_fl_oz?: number): ExtraPart[] => [
  ...MORE_EXTRAS.map((key) => extra_part(totals, key)),
  water_part(water_glasses, water_fl_oz),
];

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
  const week = week_stats(days, show_calories);
  return week.headline ? [week.headline, ...week.stats.map((stat) => stat.spoken)] : [];
}

/** One tile of the week's summary: a big number, what it counts, and the sentence a screen reader hears for it. */
export type WeekStat = {
  key: "calories" | "protein_g" | "carbs_g" | "fat_g" | "fiber_g" | "fruit_veg_servings" | "water";
  /** "522", "1.5". */
  value: string;
  /** "calories a day", "g protein a day", "glasses of water in all". */
  label: string;
  /** "3 of 4 logged days with complete details", when not every logged day counts. */
  note: string | null;
  /** "Calories: about 522 a day." */
  spoken: string;
};

/**
 * The week's summary as data: "You logged something on 2 of 4 days." and one stat a tile, averaged over the logged
 * days that know it. Plain facts, no scores. Calories only while they're shown. Nothing logged: no headline.
 */
export function week_stats(days: readonly DaySummary[], show_calories = true): { headline: string | null; stats: WeekStat[] } {
  const logged = days.filter((d) => d.entries > 0 || d.water > 0);
  if (!logged.length) return { headline: null, stats: [] };
  const with_food = days.filter((d) => d.entries > 0);
  const sum = (pick: (d: DaySummary) => number) => days.reduce((n, d) => n + pick(d), 0);
  const note = (count: number) => (count < with_food.length ? `${count} of ${with_food.length} logged days with complete details` : null);
  const qualification = (count: number) => (count < with_food.length ? ` (${note(count)})` : "");
  const headline = `You logged something on ${logged.length} of ${days.length} day${days.length === 1 ? "" : "s"}.`;
  const stats: WeekStat[] = [];
  if (with_food.length) {
    const calories = with_food.filter((d) => d.calories !== null);
    if (show_calories && calories.length) {
      const average = Math.round(calories.reduce((n, d) => n + (d.calories ?? 0), 0) / calories.length).toLocaleString("en-US");
      stats.push({
        key: "calories",
        value: average,
        label: "calories a day",
        note: note(calories.length),
        spoken: `Calories: about ${average} a day${qualification(calories.length)}.`,
      });
    }
    for (const [key, label, unit] of [
      ["protein_g", "Protein", "g"],
      ["carbs_g", "Carbs", "g"],
      ["fat_g", "Fat", "g"],
      ["fiber_g", "Fiber", "g"],
      ["fruit_veg_servings", "Fruit and veg", "serving"],
    ] as const) {
      const measured = with_food.filter((day) => day.extras.known[key] === day.entries);
      if (!measured.length) continue;
      const average = measured.reduce((total, day) => total + day.extras[key], 0) / measured.length;
      const value = key === "fruit_veg_servings" ? Math.round(average * 2) / 2 : Math.round(average);
      const units = `${unit}${unit === "serving" && value !== 1 ? "s" : ""}`;
      stats.push({
        key,
        value: String(value),
        label: unit === "g" ? `g ${label.toLowerCase()} a day` : `${units} of fruit and veg a day`,
        note: note(measured.length),
        spoken: `${label}: about ${value} ${units} a day${qualification(measured.length)}.`,
      });
    }
  }
  const water = sum((d) => d.water);
  if (water) {
    const glasses = `glass${water === 1 ? "" : "es"}`;
    stats.push({
      key: "water",
      value: String(water),
      label: `${glasses} of water in all`,
      note: null,
      spoken: `Water: ${water} ${glasses} in all.`,
    });
  }
  return { headline, stats };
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

/**
 * One day of the look-back chart. `value` is null for a day with nothing logged (or not yet here), or whose amount
 * isn't known, never zero. `partial`: some of the day's entries don't know the amount, so `value` is only a minimum.
 */
export type ChartDay = {
  day: string;
  /** "Monday". */
  name: string;
  /** "M". */
  short: string;
  value: number | null;
  partial: boolean;
  today: boolean;
  /** "Monday, 1,850 calories, under goal". */
  spoken: string;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
/** "2026-12-06" → "Sunday", by the local calendar (noon, so a daylight-saving change never moves the day). */
const weekday_of = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d, 12);
  return Number.isNaN(date.getTime()) ? day : WEEKDAYS[date.getDay()];
};

/**
 * The week's chart, a day at a time in the order given: one bar a day (calories, or protein when calories are hidden), with its
 * sentence for screen readers, and "On target 4 of 6 days" when there's a goal and calories are shown. Days with
 * nothing logged are empty and aren't counted.
 */
export function week_chart(
  days: readonly { day: string; value: number | null; logged?: boolean; partial?: boolean }[],
  options: { today: string; goal: number | null; show_calories: boolean },
): { metric: "calories" | "protein"; days: ChartDay[]; on_target: string | null; partial_note: string | null } {
  const metric = options.show_calories ? "calories" : "protein";
  const goal = options.show_calories ? options.goal : null;
  const what = metric === "calories" ? "calories" : "protein";
  const chart = days.map(({ day, value, logged = value !== null, partial = false }): ChartDay => {
    // Named by the date itself, so a week can start on Sunday (Home's weekly summary) or Monday.
    const name = weekday_of(day);
    const amount = value === null ? null : Math.round(value);
    const part = amount !== null && partial;
    const said =
      amount === null
        ? day > options.today
          ? "not yet"
          : logged
            ? `${what} not known`
            : "nothing logged"
        : part
          ? `at least ${n(amount)}${metric === "calories" ? " calories" : " g protein"}, some entries have no ${what}`
          : metric === "calories"
            ? `${n(amount)} calories${goal ? (amount <= goal ? ", under goal" : on_target(amount, goal) ? ", near goal" : ", over goal") : ""}`
            : `${n(amount)} g protein`;
    return {
      day,
      name,
      short: name.slice(0, 1),
      value: amount,
      partial: part,
      today: day === options.today,
      spoken: `${name}${day === options.today ? ", today" : ""}, ${said}`,
    };
  });
  // Only days whose whole amount is known count toward the goal: a minimum can't say a day was on target.
  const counted = chart.filter((d) => d.value !== null && !d.partial);
  const hits = goal ? counted.filter((d) => on_target(d.value as number, goal)).length : 0;
  const any_partial = chart.some((d) => d.partial);
  const any_unknown = days.some((d, i) => d.value === null && (d.logged ?? false) && chart[i].day <= options.today);
  const not_counted = goal ? " Those days aren't counted toward the goal." : "";
  return {
    metric,
    days: chart,
    on_target: goal && counted.length ? `On target ${hits} of ${counted.length} day${counted.length === 1 ? "" : "s"}` : null,
    partial_note: any_partial
      ? `Paler bars are minimums: some entries have no ${what}.${not_counted}`
      : any_unknown
        ? `Some days have no ${what} known, so they have no bar.${not_counted}`
        : null,
  };
}
