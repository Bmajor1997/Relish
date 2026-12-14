// The Weekly Wrap: last week (Sunday to Saturday, the phone's own calendar) told as a short story on Sunday mornings.
// Pure functions, so every number and sentence is tested on its own. The same honesty rules as the Log: days with
// nothing logged are "not logged", never zero; a day or a total that only partly knows a number says so; no scores.
import { calorie_summary, entry_calories } from "../log/calories";
import { entry_alcohol_calories, entry_extras } from "../log/extras";
import { entry_title } from "../log/logDisplay";
import type { LogEntry, WaterDay } from "../log/portionLog";
import { extra_of, type DayExtras } from "./logFacts";
import { entry_macro_calories, MACRO_KEYS, type MacroKey } from "./macros";
import { previous_week, week_range } from "./weekSummary";

/** The Wrap opens on Sunday from 6 in the morning, local time, and stays until Sunday ends. */
export const WRAP_DAY = 0;
export const WRAP_HOUR = 6;

export const wrap_open = (now: Date) => now.getDay() === WRAP_DAY && now.getHours() >= WRAP_HOUR;

/** Which week a Wrap is about, as the key its "watched" mark is kept under: that week's Sunday. */
export const wrap_week_key = (now: Date) => previous_week(now)[0];

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const date_of = (key: string) => {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12);
};
const n = (value: number) => Math.round(value).toLocaleString("en-US");

export type WrapDay = {
  day: string;
  /** "Sunday". */
  name: string;
  /** "S". */
  short: string;
  logged: boolean;
  /** The day's calories, or null when none of its entries knows them. */
  calories: number | null;
  /** Some entries have calories and some don't: `calories` is a minimum. */
  partial: boolean;
  /** Where the day's known calories came from, for the stacked bar. Adds up to `calories`. */
  sections: Record<MacroKey, number>;
  /** "Tuesday: 1,850 calories", "Thursday: nothing logged", "Friday: at least 900 calories, some entries have none". */
  spoken: string;
};

export type WrapFavorite = { label: string; count: number; dish_id: string | null; kind: LogEntry["kind"] };

export type WeeklyWrap = {
  days: WrapDay[];
  range: { label: string; spoken: string };
  logged_days: number;
  empty: boolean;
  /** Average calories over the days whose calories are fully known. */
  average: { calories: number; days: number; goal: number | null } | null;
  /** The week's known calories split by source (whole percents adding to 100), and whether anything was missing. */
  plate: { shares: Record<MacroKey, number>; grams: { protein_g: number; carbs_g: number; fat_g: number }; partial: boolean } | null;
  /** What was had most, then recipes from the collection that were logged (most first). */
  favorite: WrapFavorite | null;
  recipes: WrapFavorite[];
  /** Two to four plain facts: the day with the most protein, water, fruit and veg, recipes cooked. */
  highlights: { key: string; value: string; label: string }[];
};

const ZERO = (): Record<MacroKey, number> => ({ protein: 0, carbs: 0, fat: 0, alcohol: 0, other: 0 });

export function weekly_wrap(entries: readonly LogEntry[], water: Record<string, WaterDay>, now: Date, goal: number | null): WeeklyWrap {
  const keys = previous_week(now);
  const in_week = entries.filter((entry) => keys.includes(entry.at.slice(0, 10)));
  const plate_sum = ZERO();
  const grams = { protein_g: 0, carbs_g: 0, fat_g: 0 };
  let plate_partial = false;
  const days = keys.map((day): WrapDay => {
    const on_day = in_week.filter((entry) => entry.at.slice(0, 10) === day);
    const name = WEEKDAYS[date_of(day).getDay()];
    const sections = ZERO();
    for (const entry of on_day) {
      const calories = entry_calories(entry);
      const extras: DayExtras = entry_extras(entry);
      if (calories === null || calories <= 0) {
        plate_partial = true;
        continue;
      }
      const parts = entry_macro_calories(calories, extras, entry_alcohol_calories(entry));
      for (const key of MACRO_KEYS) sections[key] += parts[key];
      if (parts.other > 0.5) plate_partial = true;
      grams.protein_g += extra_of(extras, "protein_g") ?? 0;
      grams.carbs_g += extra_of(extras, "carbs_g") ?? 0;
      grams.fat_g += extra_of(extras, "fat_g") ?? 0;
    }
    for (const key of MACRO_KEYS) plate_sum[key] += sections[key];
    const summary = calorie_summary(on_day);
    const known = on_day.length > 0 && summary.missing < on_day.length;
    const partial = known && (summary.missing > 0 || summary.at_least);
    const calories = known ? Math.round(summary.total) : null;
    const said = !on_day.length
      ? "nothing logged"
      : calories === null
        ? "calories not known"
        : `${partial ? "at least " : ""}${n(calories)} calories${partial ? ", some entries have none" : ""}`;
    return { day, name, short: name.slice(0, 1), logged: on_day.length > 0, calories, partial, sections, spoken: `${name}: ${said}` };
  });
  const logged_days = days.filter((d) => d.logged).length + days.filter((d) => !d.logged && (water[d.day]?.glasses ?? 0) > 0).length;
  const complete = days.filter((d) => d.logged && d.calories !== null && !d.partial);
  const average = complete.length
    ? { calories: Math.round(complete.reduce((sum, d) => sum + (d.calories ?? 0), 0) / complete.length), days: complete.length, goal }
    : null;
  const plate_total = MACRO_KEYS.reduce((sum, key) => sum + plate_sum[key], 0);
  const plate =
    plate_total > 0 ? { shares: whole_percents(plate_sum, plate_total), grams: round_grams(grams), partial: plate_partial } : null;

  // Favorites: what was had most (by name), and the Revel recipes logged.
  const groups = new Map<string, WrapFavorite>();
  for (const entry of in_week) {
    const label = entry_title(entry).trim();
    const key = label.toLowerCase();
    const found = groups.get(key);
    if (found) found.count += 1;
    else groups.set(key, { label, count: 1, dish_id: entry.manual ? null : (entry.bundled_id ?? null), kind: entry.kind });
  }
  const ranked = [...groups.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const favorite = ranked[0] && ranked[0].count >= 2 ? ranked[0] : null;
  const recipes = ranked.filter((item) => item.dish_id !== null).slice(0, 3);

  const highlights: WeeklyWrap["highlights"] = [];
  const protein_days = keys.map((day) => {
    const on_day = in_week.filter((entry) => entry.at.slice(0, 10) === day);
    const known = on_day.filter((entry) => extra_of(entry_extras(entry), "protein_g") !== null);
    return {
      day,
      grams: known.reduce((sum, e) => sum + (extra_of(entry_extras(e), "protein_g") ?? 0), 0),
      all: known.length === on_day.length,
    };
  });
  const top_protein = protein_days.filter((d) => d.grams > 0).sort((a, b) => b.grams - a.grams)[0];
  if (top_protein)
    highlights.push({
      key: "protein",
      value: `${top_protein.all ? "" : "≥"}${n(top_protein.grams)} g`,
      label: `protein on ${WEEKDAYS[date_of(top_protein.day).getDay()]}, your highest day`,
    });
  const glasses = keys.reduce((sum, day) => sum + (water[day]?.glasses ?? 0), 0);
  if (glasses) highlights.push({ key: "water", value: n(glasses), label: `glass${glasses === 1 ? "" : "es"} of water` });
  const produce = in_week.map((entry) => extra_of(entry_extras(entry), "fruit_veg_servings"));
  const produce_known = produce.filter((v): v is number => v !== null);
  const produce_total = Math.round(produce_known.reduce((a, b) => a + b, 0) * 2) / 2;
  if (produce_total > 0)
    highlights.push({
      key: "produce",
      value: `${produce_known.length < produce.length ? "≥" : ""}${produce_total}`,
      label: `serving${produce_total === 1 ? "" : "s"} of fruit and veg`,
    });
  const cooked = in_week.filter((entry) => !entry.manual).length;
  if (cooked) highlights.push({ key: "recipes", value: n(cooked), label: `recipe${cooked === 1 ? "" : "s"} cooked from the collection` });

  return {
    days,
    range: week_range(keys),
    logged_days,
    empty: logged_days === 0,
    average,
    plate,
    favorite,
    recipes,
    highlights,
  };
}

/** Shares as whole percents that add up to exactly 100 (largest remainders get the leftover points). */
function whole_percents(sum: Record<MacroKey, number>, total: number): Record<MacroKey, number> {
  const raw = MACRO_KEYS.map((key) => ({ key, exact: (sum[key] / total) * 100 }));
  const out = ZERO();
  let used = 0;
  for (const { key, exact } of raw) {
    out[key] = Math.floor(exact);
    used += out[key];
  }
  for (const { key } of [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, 100 - used)) out[key] += 1;
  return out;
}
const round_grams = (g: { protein_g: number; carbs_g: number; fat_g: number }) => ({
  protein_g: Math.round(g.protein_g),
  carbs_g: Math.round(g.carbs_g),
  fat_g: Math.round(g.fat_g),
});

/** The one sentence under the average: against the goal when there is one, never a grade. */
export function average_line(average: NonNullable<WeeklyWrap["average"]>): string {
  const days = `over the ${average.days} day${average.days === 1 ? "" : "s"} with complete calories`;
  if (!average.goal) return `A day, on average, ${days}.`;
  const gap = average.calories - average.goal;
  if (Math.abs(gap) <= average.goal * 0.1) return `Right around your ${n(average.goal)} goal, ${days}.`;
  return `${n(Math.abs(gap))} ${gap < 0 ? "under" : "over"} your ${n(average.goal)} goal, ${days}.`;
}
